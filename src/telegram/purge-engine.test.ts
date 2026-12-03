import { tl } from '@mtcute/web'
import { describe, expect, it } from 'vitest'
import { runPurge, sleepWithSignal, type PurgeAdapter } from './purge-engine'
import type { PurgeSnapshot } from './types'

function createFakeAdapter(options: {
  initialIds: number[]
  undeletableIds?: number[]
  stragglersOnVerify1?: number[]
  floodWaitOnDeleteCall?: { callIndex: number; seconds: number }
}) {
  let messages = [...options.initialIds].sort((a, b) => b - a)
  const undeletable = new Set(options.undeletableIds ?? [])
  const stragglers = [...(options.stragglersOnVerify1 ?? [])]
  let deleteCalls = 0
  let verifyCount = 0

  const adapter: PurgeAdapter = {
    async searchOwnPage(_chatId, offsetId, limit) {
      if (offsetId === 0 && stragglers.length > 0 && messages.length === 0) {
        verifyCount++
        if (verifyCount === 1) {
          messages = [...stragglers].sort((a, b) => b - a)
          stragglers.length = 0
        }
      }

      const filtered = offsetId > 0 ? messages.filter((id) => id < offsetId) : [...messages]
      return {
        ids: filtered.slice(0, limit),
        total: messages.length,
      }
    },
    async deleteBatch(_chatId, ids) {
      deleteCalls++
      if (
        options.floodWaitOnDeleteCall &&
        deleteCalls === options.floodWaitOnDeleteCall.callIndex
      ) {
        throw new tl.RpcError(420, `FLOOD_WAIT_${options.floodWaitOnDeleteCall.seconds}` as never)
      }
      messages = messages.filter((id) => !ids.includes(id) || undeletable.has(id))
    },
    sleep: (ms, signal) => sleepWithSignal(Math.min(ms, 2), signal),
  }

  return {
    adapter,
    getRemaining: () => [...messages],
  }
}

describe('runPurge', () => {
  it('deletes >100 messages across multiple batches and verifies 0 remain', async () => {
    const ids = Array.from({ length: 245 }, (_, i) => i + 1)
    const { adapter, getRemaining } = createFakeAdapter({ initialIds: ids })
    const updates: PurgeSnapshot[] = []

    const finalState = await runPurge(adapter, {
      chatId: -10012345,
      initialCount: 245,
      batchSize: 100,
      batchDelayMs: 0,
      verifySettleMs: 0,
      onUpdate: (s) => updates.push(s),
    })

    expect(finalState.phase).toBe('completed')
    expect(finalState.deletedCount).toBe(245)
    expect(finalState.remainingCount).toBe(0)
    expect(getRemaining()).toEqual([])
    expect(updates.some((u) => u.phase === 'verifying')).toBe(true)
  })

  it('handles FLOOD_WAIT mid-batch with countdown ticks and resumes', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => i + 1)
    const { adapter } = createFakeAdapter({
      initialIds: ids,
      floodWaitOnDeleteCall: { callIndex: 2, seconds: 3 },
    })
    const floodTicks: number[] = []

    const finalState = await runPurge(adapter, {
      chatId: -10012345,
      initialCount: 150,
      batchSize: 100,
      batchDelayMs: 0,
      verifySettleMs: 0,
      onUpdate: (s) => {
        if (s.phase === 'flood_wait') {
          floodTicks.push(s.floodWaitSeconds)
        }
      },
    })

    expect(floodTicks).toEqual([3, 2, 1])
    expect(finalState.phase).toBe('completed')
    expect(finalState.deletedCount).toBe(150)
  })

  it('runs a follow-up pass when verification finds stragglers and finishes at 0', async () => {
    const ids = [10, 20, 30]
    const { adapter } = createFakeAdapter({
      initialIds: ids,
      stragglersOnVerify1: [5, 8],
    })
    const passesSeen = new Set<number>()

    const finalState = await runPurge(adapter, {
      chatId: -100999,
      initialCount: 3,
      batchSize: 10,
      batchDelayMs: 0,
      verifySettleMs: 0,
      onUpdate: (s) => passesSeen.add(s.pass),
    })

    expect(finalState.phase).toBe('completed')
    expect(finalState.deletedCount).toBe(5)
    expect(finalState.remainingCount).toBe(0)
    expect(passesSeen.has(2)).toBe(true)
  })

  it('stops early without looping infinitely when stuck undeletable IDs remain', async () => {
    const { adapter } = createFakeAdapter({
      initialIds: [1, 2, 3, 4],
      undeletableIds: [2],
    })

    const finalState = await runPurge(adapter, {
      chatId: -100999,
      initialCount: 4,
      maxPasses: 3,
      batchSize: 10,
      batchDelayMs: 0,
      verifySettleMs: 0,
      onUpdate: () => {},
    })

    expect(finalState.phase).toBe('completed_with_remaining')
    expect(finalState.pass).toBe(1)
    expect(finalState.remainingCount).toBe(1)
    expect(finalState.undeletableCount).toBe(1)
  })

  it('caps verification retries at maxPasses', async () => {
    let searches = 0
    const adapter: PurgeAdapter = {
      async searchOwnPage(_chatId, offsetId) {
        searches++
        if (offsetId > 0) return { ids: [], total: 1 }
        // Return a fresh ID every pass so stuck-ID check doesn't short-circuit
        return { ids: [1000 + searches], total: 1 }
      },
      async deleteBatch() {},
      sleep: (ms, signal) => sleepWithSignal(Math.min(ms, 1), signal),
    }

    const finalState = await runPurge(adapter, {
      chatId: -100888,
      initialCount: 1,
      maxPasses: 3,
      batchDelayMs: 0,
      verifySettleMs: 0,
      onUpdate: () => {},
    })

    expect(finalState.phase).toBe('completed_with_remaining')
    expect(finalState.pass).toBe(3)
    expect(finalState.remainingCount).toBe(1)
  })

  it('stops cleanly when aborted during a flood wait', async () => {
    const controller = new AbortController()
    const adapter: PurgeAdapter = {
      async searchOwnPage() {
        return { ids: [1, 2, 3], total: 3 }
      },
      async deleteBatch() {
        throw new tl.RpcError(420, 'FLOOD_WAIT_20' as never)
      },
      sleep: (ms, signal) => sleepWithSignal(ms, signal),
    }

    const finalState = await runPurge(adapter, {
      chatId: -100777,
      initialCount: 3,
      signal: controller.signal,
      onUpdate: (s) => {
        if (s.phase === 'flood_wait') {
          controller.abort()
        }
      },
    })

    expect(finalState.phase).toBe('stopped')
  })

  it('does not inflate totalEstimated when paginated pages return a lagging search total', async () => {
    const allIds = Array.from({ length: 150 }, (_, i) => i + 1).reverse()
    let remaining = [...allIds]

    const adapter: PurgeAdapter = {
      async searchOwnPage(_chatId, offsetId, limit) {
        const filtered = offsetId > 0 ? remaining.filter((id) => id < offsetId) : [...remaining]
        return {
          ids: filtered.slice(0, limit),
          // Simulate Telegram index lag returning pre-deletion total (150) on offset pages
          total: offsetId > 0 ? 150 : remaining.length,
        }
      },
      async deleteBatch(_chatId, ids) {
        remaining = remaining.filter((id) => !ids.includes(id))
      },
      sleep: (ms, signal) => sleepWithSignal(Math.min(ms, 1), signal),
    }

    const finalState = await runPurge(adapter, {
      chatId: -100555,
      initialCount: 150,
      batchSize: 100,
      batchDelayMs: 0,
      verifySettleMs: 0,
      onUpdate: () => {},
    })

    expect(finalState.phase).toBe('completed')
    expect(finalState.deletedCount).toBe(150)
    expect(finalState.totalEstimated).toBe(150)
  })
})
