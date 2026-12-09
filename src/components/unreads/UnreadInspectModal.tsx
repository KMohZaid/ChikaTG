import type { TelegramClient } from '@mtcute/web'
import {
  AlertTriangle,
  Archive,
  BarChart3,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  FileText,
  Hash,
  Headphones,
  Mic,
  Play,
  RefreshCw,
  Sticker,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { friendlyTelegramError } from '../../lib/utils'
import { loadAvatarObjectUrl } from '../../telegram/client-manager'
import { isAbortError } from '../../telegram/flood-wait'
import type { CachedDialog, DialogKind } from '../../telegram/types'
import {
  buildTelegramMessageLink,
  fetchCustomEmojiMediaMap,
  fetchPollVotesForMessage,
  fetchUnreadMessagesForDialog,
  getCachedUnreadFetch,
  invalidateCachedUnreadFetch,
  markDialogUnreadsAsRead,
  markSingleMessageContentsAsRead,
  setCachedUnreadFetch,
  type CustomEmojiMedia,
  type PollVoterEntry,
  type UnreadMessageItem,
  type UnreadMetric,
} from '../../telegram/unreads'
import { DashRing } from '../loading-ui/DashRing'
import { Avatar } from '../ui/Avatar'
import { ReactionEmojiBadge } from './ReactionEmojiBadge'

interface UnreadInspectModalProps {
  accountId: string
  dialog: CachedDialog
  avatarUrl?: string | null
  metric: Exclude<UnreadMetric, 'messages'>
  getClient: () => Promise<TelegramClient>
  onSyncCount?: (dialogId: number, count: number) => void
  onMarkedAsRead: (dialogId: number) => void
  onClose: () => void
}

type PendingMarkConfirm =
  | { mode: 'all' }
  | { mode: 'single'; item: UnreadMessageItem }

interface PollVotesState {
  loading: boolean
  expanded: boolean
  error: string | null
  voters: PollVoterEntry[] | null
}

const METRIC_LABELS: Record<Exclude<UnreadMetric, 'messages'>, string> = {
  mentions: 'Unread Mentions',
  reactions: 'Unread Reactions',
  pollVotes: 'Unread Poll Votes',
}

const KIND_LABELS: Record<DialogKind, string> = {
  group: 'Basic Group',
  supergroup: 'Supergroup',
  forum: 'Forum',
  channel: 'Channel',
  user: 'User',
  bot: 'Bot',
}

function formatMessageTime(date: Date): string {
  try {
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

export function UnreadInspectModal({
  accountId,
  dialog,
  avatarUrl,
  metric,
  getClient,
  onSyncCount,
  onMarkedAsRead,
  onClose,
}: UnreadInspectModalProps) {
  const abortRef = useRef<AbortController | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<UnreadMessageItem[]>([])
  const [topicsById, setTopicsById] = useState<Record<number, string>>({})
  const [senderAvatars, setSenderAvatars] = useState<Record<number, string>>({})
  const [mediaUrls, setMediaUrls] = useState<Record<number, string>>({})
  const [customEmojiMap, setCustomEmojiMap] = useState<Record<string, CustomEmojiMedia>>({})
  const [markingRead, setMarkingRead] = useState(false)
  const [pendingConfirm, setPendingConfirm] = useState<PendingMarkConfirm | null>(null)
  const [pollVotesMap, setPollVotesMap] = useState<Record<number, PollVotesState>>({})
  const [toast, setToast] = useState<{ text: string; kind: 'info' | 'success' } | null>(null)

  const showToast = useCallback((text: string, kind: 'info' | 'success') => {
    setToast({ text, kind })
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, 4000)
  }, [])

  const showUnsupportedPlayToast = useCallback(() => {
    showToast("You can't play it here yet, open message in chat for that", 'info')
  }, [showToast])

  const hydrateUnreadMedia = useCallback(
    async (
      client: TelegramClient,
      fetchedItems: UnreadMessageItem[],
      signal: AbortSignal,
    ) => {
      const customIds = fetchedItems
        .flatMap((it) => it.unreadReactions)
        .map((r) => r.customEmojiId)
        .filter((id): id is string => Boolean(id))
      if (customIds.length > 0) {
        void fetchCustomEmojiMediaMap(client, customIds, { signal }).then((map) => {
          if (!signal.aborted && Object.keys(map).length > 0) {
            setCustomEmojiMap((prev) => ({ ...prev, ...map }))
          }
        })
      }

      const seenSenders = new Set<number>()
      for (const item of fetchedItems) {
        if (signal.aborted) break

        if (item.senderId && item.senderPhotoLocation && !seenSenders.has(item.senderId)) {
          seenSenders.add(item.senderId)
          const senderId = item.senderId
          void loadAvatarObjectUrl(
            accountId,
            `peer:${senderId}`,
            client,
            item.senderPhotoLocation,
          ).then((url) => {
            if (url && !signal.aborted) {
              setSenderAvatars((prev) => ({ ...prev, [senderId]: url }))
            }
          })
        }

        if (item.mediaLocation) {
          const msgId = item.id
          const loc = item.mediaLocation
          void (async () => {
            try {
              const buf = await client.downloadAsBuffer(loc)
              if (signal.aborted) return
              const copy = new Uint8Array(buf.byteLength)
              copy.set(buf)
              const url = URL.createObjectURL(new Blob([copy], { type: 'image/jpeg' }))
              setMediaUrls((prev) => ({ ...prev, [msgId]: url }))
            } catch {
              // Keep graceful fallback placeholder if media thumbnail fails
            }
          })()
        }
      }
    },
    [accountId],
  )

  const loadUnreads = useCallback(
    async (forceRefresh = false) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      if (!forceRefresh) {
        const cached = getCachedUnreadFetch(accountId, dialog.id, metric)
        if (cached) {
          setItems(cached.result.items)
          setTopicsById(cached.result.topicsById)
          setLoading(false)
          setError(null)
          onSyncCount?.(dialog.id, cached.result.totalCount)
          void getClient()
            .then((client) => {
              if (!controller.signal.aborted) {
                return hydrateUnreadMedia(client, cached.result.items, controller.signal)
              }
            })
            .catch(() => {})
          return
        }
      }

      setLoading(true)
      setError(null)

      try {
        const client = await getClient()
        const res = await fetchUnreadMessagesForDialog(client, dialog, metric, {
          signal: controller.signal,
        })
        if (controller.signal.aborted) return

        setCachedUnreadFetch(accountId, dialog.id, metric, res)
        setItems(res.items)
        setTopicsById(res.topicsById)
        setLoading(false)
        onSyncCount?.(dialog.id, res.totalCount)

        void hydrateUnreadMedia(client, res.items, controller.signal)
      } catch (err) {
        if (!isAbortError(err, controller.signal)) {
          setError(friendlyTelegramError(err))
          setLoading(false)
        }
      }
    },
    [accountId, dialog, getClient, hydrateUnreadMedia, metric, onSyncCount],
  )

  useEffect(() => {
    void loadUnreads()
    return () => {
      abortRef.current?.abort()
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [loadUnreads])

  useEffect(() => {
    return () => {
      for (const url of Object.values(mediaUrls)) {
        URL.revokeObjectURL(url)
      }
    }
  }, [mediaUrls])

  const executeMarkAsRead = async (confirmTarget: PendingMarkConfirm) => {
    if (markingRead) return
    setMarkingRead(true)
    setError(null)
    try {
      const client = await getClient()
      if (confirmTarget.mode === 'all') {
        await markDialogUnreadsAsRead(client, dialog.id, metric)
        invalidateCachedUnreadFetch(accountId, dialog.id, metric)
        setPendingConfirm(null)
        onMarkedAsRead(dialog.id)
        onClose()
        return
      }

      await markSingleMessageContentsAsRead(client, dialog.id, confirmTarget.item.id)
      const nextItems = items.filter((it) => it.id !== confirmTarget.item.id)
      setItems(nextItems)
      setCachedUnreadFetch(accountId, dialog.id, metric, {
        items: nextItems,
        topicsById,
        totalCount: nextItems.length,
      })
      setPendingConfirm(null)
      onSyncCount?.(dialog.id, nextItems.length)
      showToast(`Marked message #${confirmTarget.item.id} as read.`, 'success')
    } catch (err) {
      setError(friendlyTelegramError(err))
      setPendingConfirm(null)
    } finally {
      setMarkingRead(false)
    }
  }

  const handleTogglePollVotes = async (item: UnreadMessageItem) => {
    const current = pollVotesMap[item.id]
    if (current?.expanded) {
      setPollVotesMap((prev) => ({
        ...prev,
        [item.id]: { ...prev[item.id], expanded: false },
      }))
      return
    }

    if (current?.voters) {
      setPollVotesMap((prev) => ({
        ...prev,
        [item.id]: { ...prev[item.id], expanded: true },
      }))
      return
    }

    if (item.pollInfo && !item.pollInfo.isPublic) {
      setPollVotesMap((prev) => ({
        ...prev,
        [item.id]: {
          loading: false,
          expanded: true,
          error: 'This poll is anonymous, so Telegram does not expose who voted.',
          voters: null,
        },
      }))
      return
    }

    setPollVotesMap((prev) => ({
      ...prev,
      [item.id]: { loading: true, expanded: true, error: null, voters: null },
    }))

    try {
      const client = await getClient()
      const res = await fetchPollVotesForMessage(client, dialog.id, item.id)
      setPollVotesMap((prev) => ({
        ...prev,
        [item.id]: { loading: false, expanded: true, error: null, voters: res.voters },
      }))
    } catch (err) {
      setPollVotesMap((prev) => ({
        ...prev,
        [item.id]: {
          loading: false,
          expanded: true,
          error: friendlyTelegramError(err),
          voters: null,
        },
      }))
    }
  }

  const groupedSections = useMemo(() => {
    if (dialog.kind !== 'forum') {
      return [{ topicId: null as number | null, topicTitle: null as string | null, messages: items }]
    }

    const byTopic = new Map<number, UnreadMessageItem[]>()
    for (const item of items) {
      const key = item.topicId ?? 1
      const list = byTopic.get(key)
      if (list) list.push(item)
      else byTopic.set(key, [item])
    }

    return Array.from(byTopic.entries()).map(([topicId, messages]) => ({
      topicId,
      topicTitle: topicsById[topicId] ?? (topicId === 1 ? 'General' : `Topic #${topicId}`),
      messages,
    }))
  }, [dialog.kind, items, topicsById])

  const renderConfirmCrossWarning = (confirmTarget: PendingMarkConfirm) => {
    if (metric === 'pollVotes') {
      if (confirmTarget.mode === 'single') {
        const reactions = confirmTarget.item.unreadReactions
        if (reactions.length === 0 && dialog.unreadReactionsCount <= 0) return null
        return (
          <div className="mt-3 space-y-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="size-4 shrink-0" />
              <span>Unread reactions on this message — as possibly those will get read too</span>
            </div>
            {reactions.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {reactions.map((r, idx) => (
                  <span
                    key={`${r.reactorId}:${r.emoji}:${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-zinc-950/70 px-2.5 py-1 text-zinc-100"
                  >
                    <ReactionEmojiBadge
                      emoji={r.emoji}
                      media={r.customEmojiId ? customEmojiMap[r.customEmojiId] : undefined}
                    />
                    <span>{r.reactorName}</span>
                    {r.reactorUsername && <span className="text-zinc-400">@{r.reactorUsername}</span>}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-amber-200/90">
                This chat also has {dialog.unreadReactionsCount} unread reaction(s).
              </p>
            )}
          </div>
        )
      }

      if (dialog.unreadReactionsCount > 0) {
        return (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />
            <span>
              This chat also has <strong>{dialog.unreadReactionsCount}</strong> unread reaction(s)
              — as possibly those will get read too.
            </span>
          </div>
        )
      }
    }

    if (metric === 'reactions') {
      if (confirmTarget.mode === 'single') {
        const poll = confirmTarget.item.pollInfo
        if (!poll && dialog.unreadPollVotesCount <= 0) return null
        return (
          <div className="mt-3 space-y-1.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="size-4 shrink-0" />
              <span>Poll votes on this message — as possibly those will get read too</span>
            </div>
            {poll ? (
              <div className="space-y-1 text-amber-100">
                <p className="font-medium">{poll.question}</p>
                <p className="text-amber-200/90">
                  {poll.totalVoters} total vote(s)
                  {poll.hasUnreadVotes ? ' · includes unread poll votes' : ''}
                </p>
              </div>
            ) : (
              <p className="text-amber-200/90">
                This chat also has {dialog.unreadPollVotesCount} unread poll vote(s).
              </p>
            )}
          </div>
        )
      }

      if (dialog.unreadPollVotesCount > 0) {
        return (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-100">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />
            <span>
              This chat also has <strong>{dialog.unreadPollVotesCount}</strong> unread poll vote(s)
              — as possibly those will get read too.
            </span>
          </div>
        )
      }
    }

    return null
  }

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unread-inspect-title"
      className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !markingRead) {
          onClose()
        }
      }}
    >
      <div className="relative flex max-h-[90dvh] w-full max-w-2xl min-w-0 flex-col overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="space-y-3 border-b border-zinc-800 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={dialog.title} src={avatarUrl} size="md" />
              <div className="min-w-0 flex-1">
                <h2
                  id="unread-inspect-title"
                  className="line-clamp-2 break-words font-heading text-xl text-zinc-50 sm:text-2xl"
                >
                  {dialog.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 font-medium text-zinc-200">
                    {KIND_LABELS[dialog.kind]}
                  </span>
                  {dialog.isArchived && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 font-medium text-amber-300">
                      <Archive className="size-3" />
                      Archived
                    </span>
                  )}
                  <span className="rounded-full border border-blue-500/35 bg-blue-500/15 px-2 py-0.5 font-medium text-blue-300">
                    {METRIC_LABELS[metric]}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-label="Close"
              disabled={markingRead}
              onClick={onClose}
              className="shrink-0 rounded-xl p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
            >
              <X className="size-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || markingRead}
              onClick={() => void loadUnreads(true)}
              aria-label="Refresh unread items"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50 sm:flex-initial"
            >
              <RefreshCw
                className={`size-3.5 ${loading ? 'animate-spin text-blue-400' : 'text-blue-400'}`}
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              disabled={markingRead}
              onClick={() => setPendingConfirm({ mode: 'all' })}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50 sm:flex-initial"
            >
              {markingRead ? (
                <DashRing className="size-3.5 text-white" />
              ) : (
                <CheckCheck className="size-3.5" />
              )}
              <span>Mark all read</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-w-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <DashRing className="size-10 text-blue-400" />
              <p className="text-sm text-zinc-300">
                Loading {METRIC_LABELS[metric].toLowerCase()}...
              </p>
            </div>
          ) : error ? (
            <div className="space-y-3 rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-200">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadUnreads(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800"
              >
                <RefreshCw className="size-3.5" />
                <span>Try again</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center">
              <p className="font-heading text-lg text-zinc-100">Nothing unread left here</p>
              <p className="mt-1 text-xs text-zinc-400">
                Telegram returned zero {METRIC_LABELS[metric].toLowerCase()} for this chat.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {groupedSections.map((section) => (
                <div key={section.topicId ?? 'all'} className="space-y-3">
                  {section.topicTitle && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1 text-xs font-semibold text-zinc-200">
                      <Hash className="size-3.5 text-blue-400" />
                      <span>{section.topicTitle}</span>
                      <span className="text-zinc-500">({section.messages.length})</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    {section.messages.map((item) => {
                      const msgUrl = buildTelegramMessageLink(dialog, item.id)
                      const mediaUrl = mediaUrls[item.id]
                      const senderAvatar = item.senderId ? senderAvatars[item.senderId] : undefined
                      const votesState = pollVotesMap[item.id]

                      return (
                        <article
                          key={item.id}
                          className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                        >
                          {/* Sender row */}
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <Avatar name={item.senderName} src={senderAvatar} size="sm" />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-semibold text-zinc-100">
                                    {item.senderName}
                                  </span>
                                  {item.senderUsername && (
                                    <span className="truncate text-xs text-zinc-400">
                                      @{item.senderUsername}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-zinc-500">
                                  {formatMessageTime(item.date)} · #{item.id}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={markingRead}
                                onClick={() => setPendingConfirm({ mode: 'single', item })}
                                className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-600 hover:text-white disabled:opacity-50"
                              >
                                <CheckCheck className="size-3.5" />
                                <span>Mark read</span>
                              </button>

                              <a
                                href={msgUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-blue-500 hover:bg-blue-600 hover:text-white"
                              >
                                <span>Open in chat</span>
                                <ExternalLink className="size-3" />
                              </a>
                            </div>
                          </div>

                          {/* Media preview */}
                          {item.mediaKind === 'photo' && (
                            <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
                              {mediaUrl ? (
                                <img
                                  src={mediaUrl}
                                  alt={item.text || 'Message photo'}
                                  className="max-h-72 w-full object-contain"
                                />
                              ) : (
                                <div className="flex h-36 items-center justify-center text-xs text-zinc-500">
                                  Loading photo...
                                </div>
                              )}
                            </div>
                          )}

                          {item.mediaKind === 'video' && (
                            <button
                              type="button"
                              onClick={showUnsupportedPlayToast}
                              className="group relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 text-left"
                            >
                              {mediaUrl ? (
                                <img
                                  src={mediaUrl}
                                  alt={item.mediaLabel || 'Video thumbnail'}
                                  className="max-h-64 w-full object-cover opacity-80 transition group-hover:opacity-95"
                                />
                              ) : (
                                <div className="flex h-40 w-full items-center justify-center bg-zinc-900 text-xs text-zinc-500">
                                  {item.mediaLabel || 'Video'}
                                </div>
                              )}
                              <span className="absolute flex size-12 items-center justify-center rounded-full bg-black/75 text-white ring-1 ring-white/25 transition group-hover:scale-105 group-hover:bg-blue-600">
                                <Play className="ml-0.5 size-5 fill-current" />
                              </span>
                            </button>
                          )}

                          {(item.mediaKind === 'audio' ||
                            item.mediaKind === 'voice' ||
                            item.mediaKind === 'document' ||
                            item.mediaKind === 'sticker' ||
                            item.mediaKind === 'other') && (
                            <button
                              type="button"
                              onClick={showUnsupportedPlayToast}
                              className="flex w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-left transition hover:border-zinc-700 hover:bg-zinc-800/70"
                            >
                              {mediaUrl ? (
                                <img
                                  src={mediaUrl}
                                  alt={item.mediaLabel || 'Media thumbnail'}
                                  className="size-10 shrink-0 rounded-lg object-cover"
                                />
                              ) : (
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-blue-400">
                                  {item.mediaKind === 'audio' ? (
                                    <Headphones className="size-4" />
                                  ) : item.mediaKind === 'voice' ? (
                                    <Mic className="size-4" />
                                  ) : item.mediaKind === 'sticker' ? (
                                    <Sticker className="size-4" />
                                  ) : (
                                    <FileText className="size-4" />
                                  )}
                                </span>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-zinc-100">
                                  {item.mediaLabel || 'Attachment'}
                                </p>
                                <p className="text-[11px] text-zinc-400">
                                  Tap to preview or open in chat
                                </p>
                              </div>
                            </button>
                          )}

                          {item.mediaKind === 'poll' && item.pollInfo && (
                            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 items-start gap-2">
                                  <BarChart3 className="mt-0.5 size-4 shrink-0 text-blue-400" />
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                                      {item.pollInfo.isQuiz ? 'Quiz' : 'Poll'} ·{' '}
                                      {item.pollInfo.isPublic ? 'Public' : 'Anonymous'} ·{' '}
                                      {item.pollInfo.totalVoters.toLocaleString()} vote
                                      {item.pollInfo.totalVoters === 1 ? '' : 's'}
                                    </p>
                                    <p className="mt-0.5 text-sm font-semibold text-zinc-100">
                                      {item.pollInfo.question}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => void handleTogglePollVotes(item)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-blue-500 hover:text-white"
                                >
                                  <Users className="size-3.5 text-blue-400" />
                                  <span>{votesState?.expanded ? 'Hide Votes' : 'View Votes'}</span>
                                </button>
                              </div>

                              <div className="space-y-2">
                                {item.pollInfo.options.map((opt) => {
                                  const total = Math.max(item.pollInfo?.totalVoters ?? 0, 1)
                                  const pct =
                                    (item.pollInfo?.totalVoters ?? 0) > 0
                                      ? Math.round((opt.voters / total) * 100)
                                      : 0
                                  return (
                                    <div
                                      key={opt.dataHex}
                                      className="space-y-1 rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="font-medium text-zinc-100">
                                          {opt.text}
                                          {opt.chosen && (
                                            <span className="ml-1.5 text-[10px] font-semibold text-blue-400">
                                              (You)
                                            </span>
                                          )}
                                        </span>
                                        <span className="shrink-0 tabular-nums text-zinc-300">
                                          {opt.voters.toLocaleString()} ({pct}%)
                                        </span>
                                      </div>
                                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                                        <div
                                          className="h-full rounded-full bg-blue-500 transition-[width] duration-300"
                                          style={{ width: `${pct}%` }}
                                        />
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>

                              {votesState?.expanded && (
                                <div className="space-y-2 border-t border-zinc-800 pt-2.5 text-xs">
                                  {votesState.loading ? (
                                    <div className="flex items-center gap-2 text-zinc-400">
                                      <DashRing className="size-4 text-blue-400" />
                                      <span>Loading voters...</span>
                                    </div>
                                  ) : votesState.error ? (
                                    <p className="text-amber-300">{votesState.error}</p>
                                  ) : !votesState.voters || votesState.voters.length === 0 ? (
                                    <p className="text-zinc-400">No public votes recorded yet.</p>
                                  ) : (
                                    <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                                      {votesState.voters.map((voter, idx) => {
                                        const chosenLabels = voter.optionDataHexes
                                          .map(
                                            (hex) =>
                                              item.pollInfo?.options.find((o) => o.dataHex === hex)
                                                ?.text ?? null,
                                          )
                                          .filter((t): t is string => Boolean(t))

                                        return (
                                          <div
                                            key={`${voter.voterId}:${idx}`}
                                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-950/70 px-2.5 py-1.5"
                                          >
                                            <div className="min-w-0">
                                              <span className="font-medium text-zinc-100">
                                                {voter.voterName}
                                              </span>
                                              {voter.voterUsername && (
                                                <span className="ml-1.5 text-zinc-400">
                                                  @{voter.voterUsername}
                                                </span>
                                              )}
                                            </div>
                                            {chosenLabels.length > 0 && (
                                              <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-300">
                                                {chosenLabels.join(', ')}
                                              </span>
                                            )}
                                          </div>
                                        )
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Text / Caption */}
                          {item.text && (
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-200">
                              {item.text}
                            </p>
                          )}

                          {/* Unread reactions list */}
                          {metric === 'reactions' &&
                            (item.unreadReactions.length > 0 ? (
                              <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                                  Unread reaction{item.unreadReactions.length === 1 ? '' : 's'}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {item.unreadReactions.map((reaction, idx) => (
                                    <div
                                      key={`${reaction.reactorId}:${reaction.emoji}:${idx}`}
                                      className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200"
                                    >
                                      <ReactionEmojiBadge
                                        emoji={reaction.emoji}
                                        media={
                                          reaction.customEmojiId
                                            ? customEmojiMap[reaction.customEmojiId]
                                            : undefined
                                        }
                                      />
                                      <span className="font-medium text-zinc-100">
                                        {reaction.reactorName}
                                      </span>
                                      {reaction.reactorUsername && (
                                        <span className="text-zinc-400">
                                          @{reaction.reactorUsername}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : item.reactionSummary.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {item.reactionSummary.map((rc, idx) => (
                                  <span
                                    key={`${rc.emoji}:${idx}`}
                                    className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-xs text-zinc-200"
                                  >
                                    <span>{rc.emoji}</span>
                                    <span className="font-semibold tabular-nums">{rc.count}</span>
                                  </span>
                                ))}
                              </div>
                            ) : null)}
                        </article>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mark as read confirmation dialog */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mark-read-confirm-title"
          className="fixed inset-0 z-[55] flex items-center justify-center overscroll-contain bg-black/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !markingRead) {
              setPendingConfirm(null)
            }
          }}
        >
          <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <h3 id="mark-read-confirm-title" className="font-heading text-xl text-zinc-50">
              {pendingConfirm.mode === 'all' ? 'Mark all as read?' : 'Mark message as read?'}
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-zinc-300">
              {pendingConfirm.mode === 'all'
                ? `This will mark all ${METRIC_LABELS[metric].toLowerCase()} in ${dialog.title} as read.`
                : `Double-check that you want to mark this message as read:`}
            </p>

            {pendingConfirm.mode === 'single' && (
              <div className="mt-3 space-y-1.5 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-400">
                  <span className="font-semibold text-zinc-100">
                    {pendingConfirm.item.senderName}
                    {pendingConfirm.item.senderUsername && (
                      <span className="ml-1 font-normal text-zinc-400">
                        @{pendingConfirm.item.senderUsername}
                      </span>
                    )}
                  </span>
                  <span>
                    {formatMessageTime(pendingConfirm.item.date)} · #{pendingConfirm.item.id}
                  </span>
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap break-words text-sm text-zinc-200">
                  {pendingConfirm.item.text ||
                    pendingConfirm.item.pollQuestion ||
                    pendingConfirm.item.mediaLabel ||
                    'Message'}
                </p>
              </div>
            )}

            {renderConfirmCrossWarning(pendingConfirm)}

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={markingRead}
                onClick={() => setPendingConfirm(null)}
                className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={markingRead}
                onClick={() => void executeMarkAsRead(pendingConfirm)}
                className={
                  pendingConfirm.mode === 'all'
                    ? 'inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-50'
                    : 'inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50'
                }
              >
                {markingRead ? (
                  <DashRing className="size-4 text-white" />
                ) : (
                  <CheckCheck className="size-4" />
                )}
                <span>Confirm</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-right status notice */}
      {toast && (
        <div
          role="status"
          className={
            toast.kind === 'success'
              ? 'fixed bottom-4 right-4 z-[60] flex max-w-sm items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-zinc-900 px-4 py-3 text-xs font-medium text-emerald-100 shadow-2xl'
              : 'fixed bottom-4 right-4 z-[60] flex max-w-sm items-center gap-3 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-xs font-medium text-zinc-100 shadow-2xl'
          }
        >
          {toast.kind === 'success' && (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          )}
          <span className="flex-1">{toast.text}</span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setToast(null)}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal
}
