import type { TelegramClient } from '@mtcute/web'
import {
  AlertTriangle,
  CheckCircle2,
  PauseCircle,
  RefreshCw,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccounts } from '../../context/AccountContext'
import { formatCount, friendlyTelegramError } from '../../lib/utils'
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
  const [confirmStepVisible, setConfirmStepVisible] = useState(false)

  const abortRef = useRef<AbortController | null>(null)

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
    setConfirmStepVisible(false)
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
      const count = await fetchOwnMessageCount(client, group.id)
      setMessageCount(count)
      setSnapshot((prev) => ({
        ...prev,
        phase: 'idle',
        totalEstimated: count,
      }))
    } catch (err) {
      setSnapshot((prev) => ({
        ...prev,
        phase: 'error',
        errorMessage: friendlyTelegramError(err),
      }))
    }
  }, [getClient, group.id])

  useEffect(() => {
    void loadCount()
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
      } else if (result.remainingCount !== null) {
        setMessageCount(result.remainingCount)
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="memo-card-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) {
          onClose()
        }
      }}
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-primary-300/30 bg-background-100 shadow-2xl">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-4 border-b border-primary-300/20 px-6 py-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <Avatar
              name={group.title}
              src={avatarUrl}
              thumbSrc={group.thumbDataUrl}
              size="lg"
            />
            <div className="min-w-0">
              <h2
                id="memo-card-title"
                className="truncate font-heading text-2xl text-text-950"
              >
                {group.title}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-700">
                <span className="rounded-full bg-primary-100 px-2.5 py-0.5 font-medium text-text-900">
                  {KIND_LABELS[group.kind]}
                </span>
                {group.membersCount !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="size-3.5" />
                    {formatCount(group.membersCount)} members
                  </span>
                )}
                {group.username && <span>@{group.username}</span>}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            aria-label="Close group memo card"
            className="rounded-xl p-2 text-text-600 transition hover:bg-background-200 hover:text-text-950 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 py-6">
          {/* Counting State */}
          {snapshot.phase === 'counting' && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-primary-300/20 bg-background-50 py-8 text-center">
              <DashRing className="size-9 text-accent-500" />
              <div>
                <p className="text-sm font-semibold text-text-950">
                  Checking how many messages you sent here...
                </p>
                <p className="mt-1 text-xs text-text-600">
                  Reading only this group so Telegram won’t slow you down.
                </p>
              </div>
            </div>
          )}

          {/* Idle / Ready State */}
          {snapshot.phase === 'idle' && messageCount !== null && (
            <>
              <div className="flex items-center justify-between rounded-2xl border border-primary-300/20 bg-background-50 px-5 py-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-text-600">
                    Your messages in this group
                  </p>
                  <p className="mt-1 font-heading text-4xl tabular-nums text-text-950">
                    {formatCount(messageCount)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  title="Recheck message count"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary-300/25 bg-background-100 px-3 py-2 text-xs font-medium text-text-800 transition hover:bg-background-200/70"
                >
                  <RefreshCw className="size-3.5" />
                  Recheck
                </button>
              </div>

              <p className="text-xs leading-relaxed text-text-700">
                Deletes messages sent from your personal account for everyone in this group. Messages sent anonymously as an admin or via a linked channel aren’t included.
              </p>

              {messageCount === 0 ? (
                <div className="flex items-center gap-3 rounded-2xl border border-primary-300/25 bg-primary-100/60 px-4 py-3.5 text-sm text-text-900">
                  <CheckCircle2 className="size-5 shrink-0 text-primary-600" />
                  <span>You have no messages from your account in this group.</span>
                </div>
              ) : !confirmStepVisible ? (
                <button
                  type="button"
                  onClick={() => setConfirmStepVisible(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-accent-500 px-5 py-3.5 text-sm font-semibold text-[#f5f0f0] shadow-lg transition hover:bg-accent-600"
                >
                  <Trash2 className="size-4" />
                  <span>Delete All My Messages in This Chat!</span>
                </button>
              ) : (
                <div className="space-y-3 rounded-2xl border border-accent-500/40 bg-accent-100/45 p-4">
                  <div className="flex items-start gap-2.5 text-xs leading-relaxed text-text-950">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-accent-500" />
                    <span>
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
                    className="w-full rounded-xl py-1.5 text-xs font-medium text-text-700 transition hover:text-text-950"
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
              <div className="rounded-2xl border border-primary-300/20 bg-background-50 p-5">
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
                  <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-accent-400/35 bg-accent-100/50 px-3.5 py-2.5 text-xs font-medium text-text-950">
                    <PauseCircle className="size-4 shrink-0 text-accent-500" />
                    <span>
                      Telegram asked us to pause for{' '}
                      <strong className="tabular-nums">{snapshot.floodWaitSeconds}s</strong> — continuing automatically...
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleStop}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-primary-300/35 bg-background-50 px-4 py-2.5 text-sm font-semibold text-text-900 transition hover:bg-background-200/70"
              >
                <Square className="size-4 text-accent-500" />
                <span>Stop cleanup</span>
              </button>
            </div>
          )}

          {/* Verifying State */}
          {snapshot.phase === 'verifying' && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-primary-300/20 bg-background-50 py-8 text-center">
              <DashRing className="size-10 text-accent-500" />
              <div>
                <p className="text-sm font-semibold text-text-950">
                  Verifying that it worked...
                </p>
                <p className="mt-1 text-xs text-text-700">
                  Doing a final check on {group.title} (pass {snapshot.pass} of {snapshot.maxPasses}) and clearing any stragglers.
                </p>
              </div>
            </div>
          )}

          {/* Completed (0 remaining) */}
          {snapshot.phase === 'completed' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-primary-300/30 bg-primary-100/60 p-4">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-accent-500" />
                <div>
                  <p className="text-sm font-semibold text-text-950">
                    All clear — 0 messages from you remain!
                  </p>
                  <p className="mt-1 text-xs text-text-800">
                    Verified and removed {formatCount(snapshot.deletedCount)} message
                    {snapshot.deletedCount === 1 ? '' : 's'} for everyone in this group.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-2xl bg-accent-500 px-5 py-3 text-sm font-semibold text-[#f5f0f0] transition hover:bg-accent-600"
              >
                Done
              </button>
            </div>
          )}

          {/* Completed with remaining */}
          {snapshot.phase === 'completed_with_remaining' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-accent-400/40 bg-accent-100/50 p-4">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-accent-500" />
                <div className="space-y-1 text-xs leading-relaxed text-text-950">
                  <p className="text-sm font-semibold">
                    Deleted {formatCount(snapshot.deletedCount)} message
                    {snapshot.deletedCount === 1 ? '' : 's'},{' '}
                    {formatCount(snapshot.remainingCount ?? 0)} still reported
                  </p>
                  <p className="text-text-800">
                    {snapshot.undeletableCount > 0
                      ? 'Telegram would not delete these remaining entries — they are usually join/system notices or messages restricted by group rules.'
                      : 'Telegram search may still be catching up after bulk deletion, or a few messages could not be removed.'}
                  </p>
                </div>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  className="flex-1 rounded-2xl border border-primary-300/35 bg-background-50 px-4 py-2.5 text-sm font-semibold text-text-950 transition hover:bg-background-200/70"
                >
                  Recheck &amp; try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-2xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-[#f5f0f0] transition hover:bg-accent-600"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* Stopped Early */}
          {snapshot.phase === 'stopped' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-primary-300/25 bg-background-50 p-4 text-sm text-text-900">
                Stopped early. Removed{' '}
                <strong>{formatCount(snapshot.deletedCount)}</strong> message
                {snapshot.deletedCount === 1 ? '' : 's'} so far.
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  className="flex-1 rounded-2xl border border-primary-300/35 bg-background-50 px-4 py-2.5 text-sm font-semibold text-text-950 transition hover:bg-background-200/70"
                >
                  Check remaining
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-2xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-[#f5f0f0] transition hover:bg-accent-600"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* Error State */}
          {snapshot.phase === 'error' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-accent-500/40 bg-accent-100/50 p-4 text-sm text-text-950">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-accent-500" />
                <span>{snapshot.errorMessage ?? 'Something went wrong.'}</span>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadCount()}
                  className="flex-1 rounded-2xl border border-primary-300/35 bg-background-50 px-4 py-2.5 text-sm font-semibold text-text-950 transition hover:bg-background-200/70"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-2xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-[#f5f0f0] transition hover:bg-accent-600"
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
}
