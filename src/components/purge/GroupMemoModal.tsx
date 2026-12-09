import type { TelegramClient } from '@mtcute/web'
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  PauseCircle,
  RefreshCw,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAccounts } from '../../context/AccountContext'
import { formatCount, friendlyTelegramError } from '../../lib/utils'
import { isAbortError } from '../../telegram/flood-wait'
import { fetchOwnMessageCount } from '../../telegram/groups'
import { createMtcutePurgeAdapter, runPurge } from '../../telegram/purge-engine'
import type { EligibleGroup, PurgeSnapshot } from '../../telegram/types'
import { DashRing } from '../loading-ui/DashRing'
import { Avatar } from '../ui/Avatar'
import { HoldConfirmButton } from '../ui/HoldConfirmButton'
import { ProgressBar } from '../ui/ProgressBar'

interface GroupMemoModalProps {
  group: EligibleGroup
  avatarUrl?: string | null
  getClient: () => Promise<TelegramClient>
  onSentCountUpdated?: (groupId: number, count: number) => void
  onClose: () => void
}

const KIND_LABELS = {
  group: 'Basic Group',
  supergroup: 'Supergroup',
  forum: 'Forum Supergroup',
} as const

export function GroupMemoModal({
  group,
  avatarUrl,
  getClient,
  onSentCountUpdated,
  onClose,
}: GroupMemoModalProps) {
  const { setIsPurging } = useAccounts()

  const [snapshot, setSnapshot] = useState<PurgeSnapshot>({
    phase: 'counting',
    pass: 1,
    maxPasses: 3,
    totalEstimated: 0,
    deletedCount: 0,
    remainingCount: null,
    floodWaitSeconds: 0,
    undeletableCount: 0,
    errorMessage: null,
  })
  const [messageCount, setMessageCount] = useState<number | null>(null)
  const [countFloodWait, setCountFloodWait] = useState(0)
  const [confirmStepVisible, setConfirmStepVisible] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const countAbortRef = useRef<AbortController | null>(null)

  const isRunning =
    snapshot.phase === 'deleting' ||
    snapshot.phase === 'flood_wait' ||
    snapshot.phase === 'verifying'

  useEffect(() => {
    setIsPurging(isRunning)
    return () => {
      setIsPurging(false)
    }
  }, [isRunning, setIsPurging])

  const loadCount = useCallback(async () => {
    countAbortRef.current?.abort()
    const controller = new AbortController()
    countAbortRef.current = controller

    setConfirmStepVisible(false)
    setCountFloodWait(0)
    setSnapshot((prev) => ({
      ...prev,
      phase: 'counting',
      errorMessage: null,
      deletedCount: 0,
      remainingCount: null,
      undeletableCount: 0,
    }))

    try {
      const client = await getClient()
      const count = await fetchOwnMessageCount(client, group.id, {
        signal: controller.signal,
        onFloodWait: (seconds) => {
          if (!controller.signal.aborted) {
            setCountFloodWait(seconds)
          }
        },
      })
      if (controller.signal.aborted) return
      setCountFloodWait(0)
      setMessageCount(count)
      onSentCountUpdated?.(group.id, count)
      setSnapshot((prev) => ({
        ...prev,
        phase: 'idle',
        totalEstimated: count,
      }))
    } catch (err) {
      if (isAbortError(err, controller.signal)) return
      setCountFloodWait(0)
      setSnapshot((prev) => ({
        ...prev,
        phase: 'error',
        errorMessage: friendlyTelegramError(err),
      }))
    }
  }, [getClient, group.id])

  useEffect(() => {
    void loadCount()
    return () => {
      countAbortRef.current?.abort()
    }
  }, [loadCount])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isRunning, onClose])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const startPurge = async () => {
    const controller = new AbortController()
    abortRef.current = controller
    setConfirmStepVisible(false)

    try {
      const client = await getClient()
      const adapter = createMtcutePurgeAdapter(client)
      const result = await runPurge(adapter, {
        chatId: group.id,
        initialCount: messageCount ?? snapshot.totalEstimated,
        maxPasses: 3,
        signal: controller.signal,
        onUpdate: (next) => {
          setSnapshot(next)
        },
      })
      setSnapshot(result)
      if (result.phase === 'completed') {
        setMessageCount(0)
        onSentCountUpdated?.(group.id, 0)
      } else if (result.remainingCount !== null) {
        setMessageCount(result.remainingCount)
        onSentCountUpdated?.(group.id, result.remainingCount)
      }
    } catch (err) {
      setSnapshot((prev) => ({
        ...prev,
        phase: 'error',
        errorMessage: friendlyTelegramError(err),
      }))
    } finally {
      abortRef.current = null
    }
  }

  const handleStop = () => {
    abortRef.current?.abort()
  }

  const dialog = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="memo-card-title"
      className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) {
          onClose()
        }
      }}
    >
      <div className="relative flex max-h-[90dvh] w-full max-w-lg min-w-0 flex-col overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        {/* Top Header */}
        <div className="flex min-w-0 items-start justify-between gap-3 border-b border-zinc-800 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar
              name={group.title}
              src={avatarUrl}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <h2
                id="memo-card-title"
                className="line-clamp-2 break-words font-heading text-xl text-zinc-50 sm:text-2xl"
              >
                {group.title}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 font-medium text-zinc-200">
                  {KIND_LABELS[group.kind]}
                </span>
                {group.isArchived && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 font-medium text-amber-300">
                    <Archive className="size-3" />
                    Archived
                  </span>
                )}
                {group.membersCount !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="size-3.5" />
                    {formatCount(group.membersCount)} members
                  </span>
                )}
                {group.username && <span className="break-all">@{group.username}</span>}
                <span className="font-mono text-[11px] text-zinc-500">ID: {group.id}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            aria-label="Close group memo card"
            className="shrink-0 rounded-xl p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-w-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-5 sm:space-y-5 sm:px-6 sm:py-6">
          {/* Counting State */}
          {snapshot.phase === 'counting' && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-8 text-center">
              <DashRing className="size-9 text-blue-500" />
              <div>
                <p className="text-sm font-semibold text-zinc-100">
                  Checking how many messages you sent here...
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  {countFloodWait > 0
                    ? `Telegram asked us to pause — auto-resuming in ${countFloodWait}s`
                    : 'Reading only this group so Telegram won’t slow you down.'}
                </p>
              </div>
            </div>
          )}

          {/* Idle / Ready State */}
          {snapshot.phase === 'idle' && messageCount !== null && (
            <>
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Your messages in this group
                  </p>
                  <p className="mt-1 font-heading text-3xl tabular-nums text-zinc-50 sm:text-4xl">
                    {formatCount(messageCount)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  title="Recheck message count"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                >
                  <RefreshCw className="size-3.5" />
                  Recheck
                </button>
              </div>

              <p className="text-xs leading-relaxed text-zinc-400">
                Deletes messages sent from your personal account for everyone in this group. Messages sent anonymously as an admin or via a linked channel aren’t included.
              </p>

              {messageCount === 0 ? (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3.5 text-sm text-emerald-100">
                  <CheckCircle2 className="size-5 shrink-0 text-emerald-400" />
                  <span>You have no messages from your account in this group.</span>
                </div>
              ) : !confirmStepVisible ? (
                <button
                  type="button"
                  onClick={() => setConfirmStepVisible(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-5 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-red-500"
                >
                  <Trash2 className="size-4 shrink-0" />
                  <span>Delete All My Messages in This Chat!</span>
                </button>
              ) : (
                <div className="space-y-3 rounded-2xl border border-red-500/35 bg-red-500/10 p-4">
                  <div className="flex items-start gap-2.5 text-xs leading-relaxed text-red-100">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-400" />
                    <span className="break-words">
                      <strong>This cannot be undone.</strong> All{' '}
                      <strong>{formatCount(messageCount)}</strong> of your messages in{' '}
                      <strong>{group.title}</strong> will be deleted for everyone.
                    </span>
                  </div>

                  <HoldConfirmButton
                    durationMs={4000}
                    label="Press & hold 4s to delete all my messages"
                    holdingLabel="Keep holding to confirm..."
                    onConfirm={() => void startPurge()}
                    className="w-full"
                  />

                  <button
                    type="button"
                    onClick={() => setConfirmStepVisible(false)}
                    className="w-full rounded-xl py-1.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-100"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </>
          )}

          {/* Deleting / Flood-Wait State */}
          {(snapshot.phase === 'deleting' || snapshot.phase === 'flood_wait') && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5">
                <ProgressBar
                  value={snapshot.deletedCount}
                  max={Math.max(snapshot.totalEstimated, snapshot.deletedCount, 1)}
                  label={
                    snapshot.pass > 1
                      ? `Pass ${snapshot.pass} of ${snapshot.maxPasses} — removing remaining messages...`
                      : 'Deleting your messages...'
                  }
                />

                {snapshot.phase === 'flood_wait' && (
                  <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200">
                    <PauseCircle className="size-4 shrink-0 text-amber-400" />
                    <span>
                      Telegram asked us to pause — auto-resuming in{' '}
                      <strong className="tabular-nums text-white">{snapshot.floodWaitSeconds}s</strong>...
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleStop}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-800"
              >
                <Square className="size-4 text-red-400" />
                <span>Stop cleanup</span>
              </button>
            </div>
          )}

          {/* Verifying State */}
          {snapshot.phase === 'verifying' && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-8 text-center">
              <DashRing className="size-10 text-blue-500" />
              <div>
                <p className="text-sm font-semibold text-zinc-100">
                  Verifying that it worked...
                </p>
                <p className="mt-1 break-words text-xs text-zinc-400">
                  Doing a final check on {group.title} (pass {snapshot.pass} of {snapshot.maxPasses}) and clearing any stragglers.
                </p>
              </div>
            </div>
          )}

          {/* Completed (0 remaining) */}
          {snapshot.phase === 'completed' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-emerald-100">
                    All clear — 0 messages from you remain!
                  </p>
                  <p className="mt-1 text-xs text-emerald-200/80">
                    Verified and removed {formatCount(snapshot.deletedCount)} message
                    {snapshot.deletedCount === 1 ? '' : 's'} for everyone in this group.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
              >
                Done
              </button>
            </div>
          )}

          {/* Completed with remaining */}
          {snapshot.phase === 'completed_with_remaining' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" />
                <div className="space-y-1 text-xs leading-relaxed text-amber-100">
                  <p className="text-sm font-semibold">
                    Deleted {formatCount(snapshot.deletedCount)} message
                    {snapshot.deletedCount === 1 ? '' : 's'},{' '}
                    {formatCount(snapshot.remainingCount ?? 0)} still reported
                  </p>
                  <p className="text-amber-200/80">
                    {snapshot.undeletableCount > 0
                      ? 'Telegram would not delete these remaining entries — they are usually join/system notices or messages restricted by group rules.'
                      : 'Telegram search may still be catching up after bulk deletion, or a few messages could not be removed.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  className="min-w-[140px] flex-1 rounded-2xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-800"
                >
                  Recheck &amp; try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-w-[100px] flex-1 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* Stopped Early */}
          {snapshot.phase === 'stopped' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-200">
                Stopped early. Removed{' '}
                <strong>{formatCount(snapshot.deletedCount)}</strong> message
                {snapshot.deletedCount === 1 ? '' : 's'} so far.
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  className="min-w-[140px] flex-1 rounded-2xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-800"
                >
                  Check remaining
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-w-[100px] flex-1 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* Error State */}
          {snapshot.phase === 'error' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-100">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-400" />
                <span className="break-words">
                  {snapshot.errorMessage ?? 'Something went wrong.'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  className="min-w-[120px] flex-1 rounded-2xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-800"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-w-[100px] flex-1 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog
}
