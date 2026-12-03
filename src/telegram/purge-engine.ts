import type { TelegramClient } from '@mtcute/web'
import { friendlyTelegramError, parseFloodWaitSeconds } from '../lib/utils'
import type { PurgeSnapshot } from './types'

export interface SearchPageResult {
  ids: number[]
  total: number
}

export interface PurgeAdapter {
  searchOwnPage(chatId: number, offsetId: number, limit: number): Promise<SearchPageResult>
  deleteBatch(chatId: number, ids: number[]): Promise<void>
  sleep(ms: number, signal?: AbortSignal): Promise<void>
}

export function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'))
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    function onAbort() {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }

    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export function createMtcutePurgeAdapter(client: TelegramClient): PurgeAdapter {
  return {
    async searchOwnPage(chatId, offsetId, limit) {
      const res = await client.searchMessages({
        chatId,
        fromUser: 'me',
        offset: offsetId,
        limit,
      })
      return {
        ids: res.map((msg) => msg.id),
        total: res.total,
      }
    },
    async deleteBatch(chatId, ids) {
      if (ids.length === 0) return
      await client.deleteMessagesById(chatId, ids, { revoke: true })
    },
    sleep: sleepWithSignal,
  }
}

export interface RunPurgeOptions {
  chatId: number
  initialCount: number
  maxPasses?: number
  batchSize?: number
  batchDelayMs?: number
  verifySettleMs?: number
  signal?: AbortSignal
  onUpdate: (snapshot: PurgeSnapshot) => void
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true
  return err instanceof DOMException && err.name === 'AbortError'
}

export async function runPurge(
  adapter: PurgeAdapter,
  options: RunPurgeOptions,
): Promise<PurgeSnapshot> {
  const {
    chatId,
    initialCount,
    maxPasses = 3,
    batchSize = 100,
    batchDelayMs = 350,
    verifySettleMs = 2000,
    signal,
    onUpdate,
  } = options

  let state: PurgeSnapshot = {
    phase: 'deleting',
    pass: 1,
    maxPasses,
    totalEstimated: Math.max(initialCount, 0),
    deletedCount: 0,
    remainingCount: null,
    floodWaitSeconds: 0,
    undeletableCount: 0,
    errorMessage: null,
  }

  const emit = (patch: Partial<PurgeSnapshot>) => {
    state = { ...state, ...patch }
    onUpdate(state)
  }

  const withFloodWait = async <T,>(
    resumePhase: PurgeSnapshot['phase'],
    operation: () => Promise<T>,
  ): Promise<T> => {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError')
      }
      try {
        return await operation()
      } catch (err) {
        if (isAbortError(err, signal)) throw err
        const waitSeconds = parseFloodWaitSeconds(err)
        if (waitSeconds === null) throw err

        for (let remaining = waitSeconds; remaining > 0; remaining--) {
          emit({ phase: 'flood_wait', floodWaitSeconds: remaining })
          await adapter.sleep(1000, signal)
        }
        emit({ phase: resumePhase, floodWaitSeconds: 0 })
      }
    }
  }

  try {
    for (let pass = 1; pass <= maxPasses; pass++) {
      emit({ phase: 'deleting', pass, floodWaitSeconds: 0 })

      const passAttemptedIds = new Set<number>()
      let offsetId = 0

      while (true) {
        const page = await withFloodWait('deleting', () =>
          adapter.searchOwnPage(chatId, offsetId, batchSize),
        )

        if (page.ids.length === 0) break

        const freshIds = page.ids.filter((id) => !passAttemptedIds.has(id))
        if (freshIds.length === 0) break

        // Ensure estimate covers newly observed messages at the start of a pass;
        // on paginated pages (offsetId > 0), page.total can lag behind just-deleted batches.
        if (offsetId === 0) {
          const discoveredTotal = state.deletedCount + page.total
          if (discoveredTotal > state.totalEstimated) {
            emit({ totalEstimated: discoveredTotal })
          }
        }

        await withFloodWait('deleting', () => adapter.deleteBatch(chatId, freshIds))

        for (const id of freshIds) {
          passAttemptedIds.add(id)
        }

        const nextDeleted = state.deletedCount + freshIds.length
        emit({
          deletedCount: nextDeleted,
          totalEstimated: Math.max(state.totalEstimated, nextDeleted),
        })

        // Pagination moves strictly backward using the lowest message ID seen on this page
        const lowestId = Math.min(...page.ids)
        if (lowestId <= 1) break
        offsetId = lowestId

        if (batchDelayMs > 0) {
          await adapter.sleep(batchDelayMs, signal)
        }
      }

      emit({ phase: 'verifying', pass, floodWaitSeconds: 0 })

      if (verifySettleMs > 0) {
        await adapter.sleep(verifySettleMs, signal)
      }

      const verifyRes = await withFloodWait('verifying', () =>
        adapter.searchOwnPage(chatId, 0, batchSize),
      )

      if (verifyRes.total === 0 && verifyRes.ids.length === 0) {
        emit({
          phase: 'completed',
          remainingCount: 0,
          undeletableCount: 0,
        })
        return state
      }

      const allRemainingAlreadyAttempted =
        verifyRes.ids.length > 0 &&
        passAttemptedIds.size > 0 &&
        verifyRes.ids.every((id) => passAttemptedIds.has(id))

      if (allRemainingAlreadyAttempted) {
        const remaining = Math.max(verifyRes.total, verifyRes.ids.length)
        emit({
          phase: 'completed_with_remaining',
          remainingCount: remaining,
          undeletableCount: remaining,
        })
        return state
      }

      const remaining = Math.max(verifyRes.total, verifyRes.ids.length)
      if (pass < maxPasses) {
        emit({
          totalEstimated: Math.max(state.totalEstimated, state.deletedCount + remaining),
          remainingCount: remaining,
        })
      } else {
        emit({
          phase: 'completed_with_remaining',
          remainingCount: remaining,
        })
        return state
      }
    }

    return state
  } catch (err) {
    if (isAbortError(err, signal)) {
      emit({ phase: 'stopped', floodWaitSeconds: 0 })
      return state
    }
    emit({
      phase: 'error',
      floodWaitSeconds: 0,
      errorMessage: friendlyTelegramError(err),
    })
    return state
  }
}
