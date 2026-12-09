import type { Chat } from '@mtcute/web'
import {
  Archive,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  AtSign,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  FolderSync,
  Heart,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  Square,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigate } from 'react-router-dom'
import { DashRing } from '../components/loading-ui/DashRing'
import { Avatar } from '../components/ui/Avatar'
import { FloodWaitToast } from '../components/ui/FloodWaitToast'
import { ProgressBar } from '../components/ui/ProgressBar'
import { UnreadInspectModal } from '../components/unreads/UnreadInspectModal'
import { useAccounts } from '../context/AccountContext'
import { cn, formatCount, friendlyTelegramError } from '../lib/utils'
import { getCachedAvatarUrls } from '../telegram/client-manager'
import { isAbortError } from '../telegram/flood-wait'
import {
  clearCachedDialogUnread,
  loadCachedDialogs,
  saveCachedDialogs,
  saveCachedGroups,
  updateCachedDialogUnreadCount,
} from '../telegram/group-cache'
import {
  buildTelegramChatLink,
  fetchAllGroupsResumable,
  fetchDialogsCount,
  fetchGroupAvatarUrl,
  matchesGroupSearch,
  refreshDialogsUnreadCounts,
  type DialogScanStats,
} from '../telegram/groups'
import type { CachedDialog, DialogKind } from '../telegram/types'
import type { UnreadMetric } from '../telegram/unreads'

type SortOrder = 'desc' | 'asc'
type ScopeFilter = 'groups' | 'all'

const GROUP_KINDS = new Set<DialogKind>(['group', 'supergroup', 'forum'])

const KIND_LABELS: Record<DialogKind, string> = {
  group: 'Basic Group',
  supergroup: 'Supergroup',
  forum: 'Forum',
  channel: 'Channel',
  user: 'User',
  bot: 'Bot',
}

function getMetricValue(dialog: CachedDialog, metric: UnreadMetric): number {
  switch (metric) {
    case 'mentions':
      return dialog.unreadMentionsCount
    case 'messages':
      return dialog.unreadCount
    case 'reactions':
      return dialog.unreadReactionsCount
    case 'pollVotes':
      return dialog.unreadPollVotesCount
  }
}

function formatCachedTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return 'recently'
  }
}

export function UnreadsAcrossGroupsPage() {
  const { activeAccount, authAlert, clearAuthAlert, getActiveClient } = useAccounts()

  const chatMapRef = useRef<Map<number, Chat>>(new Map())
  const avatarRequestedRef = useRef<Set<number>>(new Set())
  const listAbortRef = useRef<AbortController | null>(null)
  const successToastTimerRef = useRef<number | null>(null)

  const [allDialogs, setAllDialogs] = useState<CachedDialog[]>([])
  const [cacheUpdatedAt, setCacheUpdatedAt] = useState<number | null>(null)
  const [dialogAvatars, setDialogAvatars] = useState<Record<number, string>>({})

  const [loadingList, setLoadingList] = useState(false)
  const [listStats, setListStats] = useState<DialogScanStats | null>(null)
  const [refreshingSubset, setRefreshingSubset] = useState<{
    processed: number
    total: number
    label: string
  } | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  const [metric, setMetric] = useState<UnreadMetric>('mentions')
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc')
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('groups')
  const [searchQuery, setSearchQuery] = useState('')

  const [selectedUnreadDialog, setSelectedUnreadDialog] = useState<CachedDialog | null>(null)
  const [pendingPrivateOpen, setPendingPrivateOpen] = useState<{
    dialog: CachedDialog
    url: string
  } | null>(null)

  const [floodWaitSeconds, setFloodWaitSeconds] = useState(0)
  const [successToast, setSuccessToast] = useState<string | null>(null)

  const cancelOngoingNetwork = useCallback(() => {
    listAbortRef.current?.abort()
    setFloodWaitSeconds(0)
    setRefreshingSubset(null)
  }, [])

  useEffect(() => {
    cancelOngoingNetwork()
    setListStats(null)
    setListError(null)
    setDialogAvatars({})
    setSelectedUnreadDialog(null)
    setPendingPrivateOpen(null)
    chatMapRef.current = new Map()
    avatarRequestedRef.current = new Set()

    if (!activeAccount) {
      setAllDialogs([])
      setCacheUpdatedAt(null)
      return
    }

    const cached = loadCachedDialogs(activeAccount.id)
    if (cached) {
      setAllDialogs(cached.dialogs)
      setCacheUpdatedAt(cached.updatedAt)
    } else {
      setAllDialogs([])
      setCacheUpdatedAt(null)
    }
  }, [activeAccount, cancelOngoingNetwork])

  useEffect(() => {
    return () => {
      cancelOngoingNetwork()
      if (successToastTimerRef.current !== null) {
        window.clearTimeout(successToastTimerRef.current)
      }
    }
  }, [cancelOngoingNetwork])

  const handleLoadAndCacheDialogs = useCallback(async () => {
    if (!activeAccount) return

    listAbortRef.current?.abort()
    const controller = new AbortController()
    listAbortRef.current = controller

    setLoadingList(true)
    setListStats(null)
    setListError(null)

    try {
      const client = await getActiveClient()
      const counts = await fetchDialogsCount(client, {
        signal: controller.signal,
        onFloodWait: (seconds) => {
          if (!controller.signal.aborted) {
            setFloodWaitSeconds(seconds)
          }
        },
      })

      if (controller.signal.aborted) return

      setListStats({
        phase: 'active',
        scannedInPhase: 0,
        totalInPhase: counts.activeCount,
        scannedTotal: 0,
        totalKnownDialogs: counts.totalCount,
        groupsCount: 0,
        ignoredChannels: 0,
        ignoredUsers: 0,
        ignoredBots: 0,
        ignoredOther: 0,
      })

      const result = await fetchAllGroupsResumable(client, {
        signal: controller.signal,
        onFloodWait: (seconds) => {
          if (!controller.signal.aborted) {
            setFloodWaitSeconds(seconds)
          }
        },
        onProgress: (groups, _phase, stats, dialogs) => {
          if (controller.signal.aborted) return
          setListStats({
            ...stats,
            totalKnownDialogs: Math.max(
              counts.totalCount,
              stats.totalKnownDialogs ?? 0,
              stats.scannedTotal,
            ),
          })
          setAllDialogs(dialogs)
          saveCachedGroups(activeAccount.id, groups)
          const savedAt = saveCachedDialogs(activeAccount.id, dialogs)
          setCacheUpdatedAt(savedAt)
        },
      })

      if (!controller.signal.aborted) {
        for (const [id, chat] of result.chatById.entries()) {
          chatMapRef.current.set(id, chat)
        }
        setAllDialogs(result.dialogs)
        setListStats(result.stats)
        saveCachedGroups(activeAccount.id, result.groups)
        const savedAt = saveCachedDialogs(activeAccount.id, result.dialogs)
        setCacheUpdatedAt(savedAt)
      }
    } catch (err) {
      if (!isAbortError(err, controller.signal)) {
        setListError(friendlyTelegramError(err))
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoadingList(false)
        setFloodWaitSeconds(0)
      }
    }
  }, [activeAccount, getActiveClient])

  const handleRefreshSpecificDialogs = useCallback(
    async (targetDialogs: CachedDialog[], label: string) => {
      if (!activeAccount || targetDialogs.length === 0) return

      listAbortRef.current?.abort()
      const controller = new AbortController()
      listAbortRef.current = controller

      setListError(null)
      setRefreshingSubset({ processed: 0, total: targetDialogs.length, label })

      try {
        const client = await getActiveClient()
        const refreshed = await refreshDialogsUnreadCounts(
          client,
          targetDialogs.map((d) => d.id),
          {
            signal: controller.signal,
            onFloodWait: (seconds) => {
              if (!controller.signal.aborted) {
                setFloodWaitSeconds(seconds)
              }
            },
            onProgress: (batch, processed, total) => {
              if (controller.signal.aborted) return
              setRefreshingSubset({ processed, total, label })
              setAllDialogs((prev) => {
                const byId = new Map(prev.map((d) => [d.id, d]))
                for (const item of batch) {
                  const existing = byId.get(item.id)
                  byId.set(item.id, {
                    ...item,
                    isArchived: existing ? existing.isArchived || item.isArchived : item.isArchived,
                  })
                }
                const merged = Array.from(byId.values())
                const savedAt = saveCachedDialogs(activeAccount.id, merged)
                setCacheUpdatedAt(savedAt)
                return merged
              })
            },
          },
        )

        if (!controller.signal.aborted) {
          setSuccessToast(
            `Refreshed unread counts for ${formatCount(refreshed.length)} chat${refreshed.length === 1 ? '' : 's'}.`,
          )
          if (successToastTimerRef.current !== null) {
            window.clearTimeout(successToastTimerRef.current)
          }
          successToastTimerRef.current = window.setTimeout(() => {
            setSuccessToast(null)
          }, 4000)
        }
      } catch (err) {
        if (!isAbortError(err, controller.signal)) {
          setListError(friendlyTelegramError(err))
        }
      } finally {
        if (!controller.signal.aborted) {
          setRefreshingSubset(null)
          setFloodWaitSeconds(0)
        }
      }
    },
    [activeAccount, getActiveClient],
  )

  const cachedGroupDialogs = useMemo(
    () => allDialogs.filter((d) => GROUP_KINDS.has(d.kind) && !d.isBanned && !d.isDeactivated),
    [allDialogs],
  )

  const scopedDialogs = useMemo(() => {
    if (scopeFilter === 'all') return allDialogs
    return allDialogs.filter((d) => GROUP_KINDS.has(d.kind) && !d.isBanned && !d.isDeactivated)
  }, [allDialogs, scopeFilter])

  const metricTotals = useMemo(() => {
    const counts: Record<UnreadMetric, number> = {
      mentions: 0,
      messages: 0,
      reactions: 0,
      pollVotes: 0,
    }
    for (const d of scopedDialogs) {
      counts.mentions += d.unreadMentionsCount
      counts.messages += d.unreadCount
      counts.reactions += d.unreadReactionsCount
      counts.pollVotes += d.unreadPollVotesCount
    }
    return counts
  }, [scopedDialogs])

  const displayedDialogs = useMemo(() => {
    const filtered = scopedDialogs.filter((d) => {
      if (getMetricValue(d, metric) <= 0) return false
      return matchesGroupSearch(d, searchQuery)
    })

    return filtered.sort((a, b) => {
      const diff = getMetricValue(a, metric) - getMetricValue(b, metric)
      if (diff !== 0) {
        return sortOrder === 'desc' ? -diff : diff
      }
      return a.title.localeCompare(b.title)
    })
  }, [metric, scopedDialogs, searchQuery, sortOrder])

  useEffect(() => {
    if (!activeAccount || displayedDialogs.length === 0) return

    let cancelled = false
    const toFetch = displayedDialogs
      .filter((d) => d.hasPhoto && !avatarRequestedRef.current.has(d.id))
      .slice(0, 24)

    if (toFetch.length === 0) return

    void (async () => {
      const cached = await getCachedAvatarUrls(
        activeAccount.id,
        toFetch.map((d) => `chat:${d.id}`),
      )
      if (cancelled) return

      const cachedUpdates: Record<number, string> = {}
      const missing: typeof toFetch = []
      for (const dialog of toFetch) {
        const cachedUrl = cached[`chat:${dialog.id}`]
        if (cachedUrl) {
          avatarRequestedRef.current.add(dialog.id)
          cachedUpdates[dialog.id] = cachedUrl
        } else {
          missing.push(dialog)
        }
      }
      if (Object.keys(cachedUpdates).length > 0) {
        setDialogAvatars((prev) => ({ ...prev, ...cachedUpdates }))
      }

      if (missing.length === 0) return

      try {
        const client = await getActiveClient()
        for (const dialog of missing) {
          if (cancelled) break
          const chatOrId = chatMapRef.current.get(dialog.id) ?? dialog.id
          avatarRequestedRef.current.add(dialog.id)
          const url = await fetchGroupAvatarUrl(activeAccount.id, client, chatOrId)
          if (url && !cancelled) {
            setDialogAvatars((prev) => ({ ...prev, [dialog.id]: url }))
          }
        }
      } catch {
        // Keep initials fallback cleanly
      }
    })()

    return () => {
      cancelled = true
    }
  }, [activeAccount, displayedDialogs, getActiveClient])

  const handleOpenDialog = (dialog: CachedDialog) => {
    const { url, isPrivate } = buildTelegramChatLink(dialog)
    if (isPrivate) {
      setPendingPrivateOpen({ dialog, url })
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleMarkedAsRead = useCallback(
    (dialogId: number) => {
      if (!activeAccount) return
      const targetTitle =
        allDialogs.find((d) => d.id === dialogId)?.title ?? 'this group'
      const updated = clearCachedDialogUnread(activeAccount.id, dialogId, metric)
      if (updated) {
        setAllDialogs(updated)
      }
      setSuccessToast(`Marked all unread items in ${targetTitle} as read.`)
      if (successToastTimerRef.current !== null) {
        window.clearTimeout(successToastTimerRef.current)
      }
      successToastTimerRef.current = window.setTimeout(() => {
        setSuccessToast(null)
      }, 4000)
    },
    [activeAccount, allDialogs, metric],
  )

  const handleSyncUnreadCount = useCallback(
    (dialogId: number, count: number) => {
      if (!activeAccount) return
      const updated = updateCachedDialogUnreadCount(activeAccount.id, dialogId, metric, count)
      if (updated) {
        setAllDialogs(updated)
      }
    },
    [activeAccount, metric],
  )

  if (!activeAccount) {
    return <Navigate to="/login?next=/unreads-across-groups" replace />
  }

  const metricChips: Array<{
    id: UnreadMetric
    label: string
    icon: typeof AtSign
    total: number
  }> = [
    { id: 'mentions', label: 'Unread Mentions', icon: AtSign, total: metricTotals.mentions },
    { id: 'messages', label: 'Unread Messages', icon: MessageSquare, total: metricTotals.messages },
    { id: 'reactions', label: 'Unread Reactions', icon: Heart, total: metricTotals.reactions },
    { id: 'pollVotes', label: 'Unread Poll Votes', icon: BarChart3, total: metricTotals.pollVotes },
  ]

  const confirmDialog =
    pendingPrivateOpen &&
    createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="private-open-title"
        className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/75 p-4 backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === e.currentTarget) setPendingPrivateOpen(null)
        }}
      >
        <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <h2 id="private-open-title" className="font-heading text-xl text-zinc-50">
              Open private chat?
            </h2>
            <button
              type="button"
              aria-label="Close confirmation"
              onClick={() => setPendingPrivateOpen(null)}
              className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="size-4" />
            </button>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-zinc-300">
            This is private chat so it will try to open chat by opening first message, you may lost
            your last unread message point if you open it now
          </p>

          <p className="mt-2 truncate text-xs text-zinc-500">
            {pendingPrivateOpen.dialog.title} · {pendingPrivateOpen.url}
          </p>

          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setPendingPrivateOpen(null)}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-800"
            >
              Cancel
            </button>
            <a
              href={pendingPrivateOpen.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setPendingPrivateOpen(null)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              <span>Open anyway</span>
              <ExternalLink className="size-4" />
            </a>
          </div>
        </div>
      </div>,
      document.body,
    )

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6 overflow-x-clip px-3.5 py-6 sm:px-6 sm:py-10">
      {authAlert && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-100">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShieldAlert className="size-4 shrink-0 text-red-400" />
            <span className="break-words">{authAlert}</span>
          </div>
          <button
            type="button"
            onClick={clearAuthAlert}
            className="shrink-0 text-xs font-semibold text-red-200 underline hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="space-y-1.5">
        <h1 className="font-heading text-2xl text-zinc-50 sm:text-4xl">
          Unreads Across Groups
        </h1>
        <p className="text-sm text-zinc-400">
          Find groups with unread mentions, messages, reactions, or poll votes — cached locally and shared with your group list.
        </p>
      </div>

      {/* Sync / Cache Card */}
      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-heading text-xl text-zinc-50">Your chat cache</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              {loadingList
                ? 'Scanning your Telegram chats for unread counts...'
                : allDialogs.length > 0
                  ? `Cached ${formatCount(allDialogs.length)} total chats on this browser${cacheUpdatedAt ? ` · Updated ${formatCachedTime(cacheUpdatedAt)}` : ''}.`
                  : 'Load your chats once to browse unread mentions, messages, reactions, and poll votes.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(loadingList || refreshingSubset) && (
              <button
                type="button"
                onClick={() => listAbortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
              >
                <Square className="size-3.5 text-red-400" />
                <span>Stop</span>
              </button>
            )}

            {cachedGroupDialogs.length > 0 && (
              <button
                type="button"
                disabled={loadingList || Boolean(refreshingSubset)}
                onClick={() =>
                  void handleRefreshSpecificDialogs(
                    cachedGroupDialogs,
                    `Refreshing unread counts for ${formatCount(cachedGroupDialogs.length)} cached groups...`,
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50 sm:text-sm"
              >
                {refreshingSubset ? (
                  <DashRing className="size-4 text-blue-400" />
                ) : (
                  <RefreshCw className="size-4 text-blue-400" />
                )}
                <span>Refresh unread counts for only cached groups</span>
              </button>
            )}

            <button
              type="button"
              disabled={loadingList || Boolean(refreshingSubset)}
              onClick={() => void handleLoadAndCacheDialogs()}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-800 disabled:opacity-50 sm:text-sm"
            >
              {loadingList ? (
                <DashRing className="size-4 text-blue-400" />
              ) : allDialogs.length > 0 ? (
                <RefreshCw className="size-4 text-blue-400" />
              ) : (
                <FolderSync className="size-4 text-blue-400" />
              )}
              <span>
                {allDialogs.length > 0 ? 'Refresh unread counts' : 'Load & cache my chats'}
              </span>
            </button>
          </div>
        </div>

        {refreshingSubset && (
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            <ProgressBar
              value={refreshingSubset.processed}
              max={Math.max(refreshingSubset.total, 1)}
              label={refreshingSubset.label}
            />
          </div>
        )}

        {listStats && (loadingList || listStats.scannedTotal > 0) && (
          <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
            {loadingList && (
              <ProgressBar
                value={listStats.scannedTotal}
                max={listStats.totalKnownDialogs ?? Math.max(listStats.scannedTotal, 1)}
                label={
                  listStats.phase === 'archived'
                    ? 'Scanning archived chats...'
                    : 'Scanning active chats...'
                }
              />
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300">
                {listStats.groupsCount.toLocaleString()} group
                {listStats.groupsCount === 1 ? '' : 's'}
              </span>
              <span className="text-zinc-400">
                Other chats cached:{' '}
                <span className="font-medium text-zinc-200">
                  {listStats.ignoredChannels.toLocaleString()} channels
                </span>
                {' · '}
                <span className="font-medium text-zinc-200">
                  {listStats.ignoredUsers.toLocaleString()} users
                </span>
                {' · '}
                <span className="font-medium text-zinc-200">
                  {listStats.ignoredBots.toLocaleString()} bots
                </span>
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Unread Metric Chips, Search & Sort Controls */}
      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex flex-wrap gap-2">
          {metricChips.map((chip) => {
            const Icon = chip.icon
            const active = metric === chip.id
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setMetric(chip.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                  active
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800',
                )}
              >
                <Icon className="size-3.5" />
                <span>{chip.label}</span>
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                    active ? 'bg-blue-500/40 text-white' : 'bg-zinc-800 text-zinc-300',
                  )}
                >
                  {formatCount(chip.total)}
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              placeholder="Filter by chat name, @username, or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
            >
              {sortOrder === 'desc' ? (
                <ArrowDownWideNarrow className="size-4 text-blue-400" />
              ) : (
                <ArrowUpNarrowWide className="size-4 text-blue-400" />
              )}
              <span>{sortOrder === 'desc' ? 'High to Low' : 'Low to High'}</span>
            </button>

            <button
              type="button"
              onClick={() => setScopeFilter((prev) => (prev === 'groups' ? 'all' : 'groups'))}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition',
                scopeFilter === 'all'
                  ? 'border-blue-500/60 bg-blue-500/15 text-blue-300'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800',
              )}
            >
              <span>{scopeFilter === 'groups' ? 'Groups only' : 'All chats'}</span>
            </button>
          </div>
        </div>
      </section>

      {listError && (
        <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-200">
          {listError}
        </div>
      )}

      {/* Results List */}
      {!loadingList && allDialogs.length === 0 ? (
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-8 text-center">
          <p className="font-heading text-xl text-zinc-50">No chats cached yet</p>
          <p className="mt-1.5 text-sm text-zinc-400">
            Click <strong className="text-zinc-200">Load &amp; cache my chats</strong> above to scan your unread mentions, messages, reactions, and poll votes.
          </p>
        </div>
      ) : displayedDialogs.length === 0 ? (
        <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-8 text-center">
          <p className="font-heading text-xl text-zinc-50">All caught up</p>
          <p className="mt-1.5 text-sm text-zinc-400">
            No {scopeFilter === 'groups' ? 'groups' : 'chats'} match this unread filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-zinc-400">
              Showing {formatCount(displayedDialogs.length)} chat
              {displayedDialogs.length === 1 ? '' : 's'}
            </p>

            <button
              type="button"
              disabled={loadingList || Boolean(refreshingSubset)}
              onClick={() =>
                void handleRefreshSpecificDialogs(
                  displayedDialogs,
                  `Refreshing unread for ${formatCount(displayedDialogs.length)} visible chat${displayedDialogs.length === 1 ? '' : 's'}...`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-blue-500 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={cn(
                  'size-3.5 text-blue-400',
                  refreshingSubset && 'animate-spin',
                )}
              />
              <span>
                Refresh unread for only those {formatCount(displayedDialogs.length)} chat
                {displayedDialogs.length === 1 ? '' : 's'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {displayedDialogs.map((dialog) => {
              const activeValue = getMetricValue(dialog, metric)
              return (
                <div
                  key={dialog.id}
                  className="flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 sm:gap-4 sm:p-4"
                >
                  <Avatar name={dialog.title} src={dialogAvatars[dialog.id]} size="md" />

                  <div className="min-w-0 flex-1 overflow-hidden">
                    <h3 className="truncate font-heading text-base leading-snug text-zinc-50 sm:text-lg">
                      {dialog.title}
                    </h3>

                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 font-medium text-zinc-200">
                        {KIND_LABELS[dialog.kind]}
                      </span>

                      {dialog.isArchived && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 font-medium text-amber-300">
                          <Archive className="size-3" />
                          Archived
                        </span>
                      )}

                      {dialog.membersCount !== null && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-zinc-400">
                          <Users className="size-3" />
                          {formatCount(dialog.membersCount)}
                        </span>
                      )}

                      {dialog.username ? (
                        <span className="max-w-full truncate text-zinc-400">@{dialog.username}</span>
                      ) : (
                        <span className="text-zinc-500">Private</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-xl border border-blue-500/35 bg-blue-500/15 px-2.5 py-1 text-xs font-bold tabular-nums text-blue-300">
                      {formatCount(activeValue)}
                    </span>

                    {metric === 'messages' ? (
                      <button
                        type="button"
                        onClick={() => handleOpenDialog(dialog)}
                        className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:border-blue-500 hover:bg-blue-600 hover:text-white"
                      >
                        <span>Open</span>
                        <ExternalLink className="size-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedUnreadDialog(dialog)}
                        className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:border-blue-500 hover:bg-blue-600 hover:text-white"
                      >
                        <span>View</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {selectedUnreadDialog && metric !== 'messages' && (
        <UnreadInspectModal
          accountId={activeAccount.id}
          dialog={selectedUnreadDialog}
          avatarUrl={dialogAvatars[selectedUnreadDialog.id]}
          metric={metric}
          getClient={getActiveClient}
          onSyncCount={handleSyncUnreadCount}
          onMarkedAsRead={handleMarkedAsRead}
          onClose={() => setSelectedUnreadDialog(null)}
        />
      )}

      {confirmDialog}

      <FloodWaitToast
        secondsRemaining={floodWaitSeconds}
        contextLabel="Scanning your chats"
        onStop={cancelOngoingNetwork}
      />

      {successToast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-zinc-900 px-4 py-3 text-xs font-medium text-emerald-100 shadow-2xl"
        >
          <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          <span className="flex-1">{successToast}</span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setSuccessToast(null)}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
