import type { Chat } from '@mtcute/web'
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  BarChart3,
  Compass,
  FolderSync,
  Link2,
  RefreshCw,
  Search,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { DashRing } from '../components/loading-ui/DashRing'
import { GroupCard } from '../components/purge/GroupCard'
import { GroupMemoModal } from '../components/purge/GroupMemoModal'
import { FloodWaitToast } from '../components/ui/FloodWaitToast'
import { ProgressBar } from '../components/ui/ProgressBar'
import { useAccounts } from '../context/AccountContext'
import { cn, friendlyTelegramError } from '../lib/utils'
import { isAbortError, sleepWithSignal } from '../telegram/flood-wait'
import { getCachedAvatarUrls } from '../telegram/client-manager'
import {
  loadCachedGroups,
  loadCachedSentCounts,
  saveCachedDialogs,
  saveCachedGroups,
  saveCachedSentCounts,
  upsertCachedGroups,
} from '../telegram/group-cache'
import {
  fetchAllGroupsResumable,
  fetchDialogsCount,
  fetchGroupAvatarUrl,
  fetchOwnMessageCount,
  lookupGroupByInput,
  matchesGroupSearch,
  searchGroupsOnTelegram,
  type DialogScanStats,
} from '../telegram/groups'
import type { EligibleGroup, GroupKind } from '../telegram/types'

type TypeFilter = 'all' | 'active' | GroupKind
type SentSort = 'default' | 'desc' | 'asc'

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

export function DeleteAllInGroupPage() {
  const { activeAccount, authAlert, clearAuthAlert, getActiveClient } = useAccounts()

  const allGroupsRef = useRef<EligibleGroup[]>([])
  const chatMapRef = useRef<Map<number, Chat>>(new Map())
  const avatarRequestedRef = useRef<Set<number>>(new Set())
  const listAbortRef = useRef<AbortController | null>(null)
  const searchAbortRef = useRef<AbortController | null>(null)
  const lookupAbortRef = useRef<AbortController | null>(null)
  const sentCountAbortRef = useRef<AbortController | null>(null)

  const [allGroups, setAllGroups] = useState<EligibleGroup[]>([])
  const [cacheUpdatedAt, setCacheUpdatedAt] = useState<number | null>(null)
  const [groupAvatars, setGroupAvatars] = useState<Record<number, string>>({})

  const [lookupInput, setLookupInput] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  const [loadingList, setLoadingList] = useState(false)
  const [listPhase, setListPhase] = useState<'active' | 'archived' | null>(null)
  const [listStats, setListStats] = useState<DialogScanStats | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchResults, setSearchResults] = useState<EligibleGroup[] | null>(null)
  const [searchSubmittedQuery, setSearchSubmittedQuery] = useState('')

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [sentSort, setSentSort] = useState<SentSort>('default')
  const [sentCounts, setSentCounts] = useState<Record<number, number>>({})
  const [fetchingSentCounts, setFetchingSentCounts] = useState<{
    processed: number
    total: number
  } | null>(null)
  const [selectedGroup, setSelectedGroup] = useState<EligibleGroup | null>(null)

  const [floodWaitSeconds, setFloodWaitSeconds] = useState(0)
  const [floodWaitLabel, setFloodWaitLabel] = useState<string | undefined>(undefined)

  const cancelOngoingNetwork = useCallback(() => {
    listAbortRef.current?.abort()
    searchAbortRef.current?.abort()
    lookupAbortRef.current?.abort()
    sentCountAbortRef.current?.abort()
    setFetchingSentCounts(null)
    setFloodWaitSeconds(0)
    setFloodWaitLabel(undefined)
  }, [])

  // Hydrate instantly from browser cache whenever the active Account changes (no auto-fetch)
  useEffect(() => {
    cancelOngoingNetwork()
    setSelectedGroup(null)
    setLookupError(null)
    setListStats(null)
    setListError(null)
    setSearchResults(null)
    setSearchSubmittedQuery('')
    setGroupAvatars({})
    chatMapRef.current = new Map()
    avatarRequestedRef.current = new Set()

    if (!activeAccount) {
      allGroupsRef.current = []
      setAllGroups([])
      setSentCounts({})
      setCacheUpdatedAt(null)
      return
    }

    setSentCounts(loadCachedSentCounts(activeAccount.id))
    const cached = loadCachedGroups(activeAccount.id)
    if (cached) {
      allGroupsRef.current = cached.groups
      setAllGroups(cached.groups)
      setCacheUpdatedAt(cached.updatedAt)
    } else {
      allGroupsRef.current = []
      setAllGroups([])
      setCacheUpdatedAt(null)
    }
  }, [activeAccount, cancelOngoingNetwork])

  useEffect(() => {
    return () => {
      cancelOngoingNetwork()
    }
  }, [cancelOngoingNetwork])

  const mergeIntoCacheAndState = useCallback(
    (incoming: EligibleGroup[], chats?: Map<number, Chat>) => {
      if (!activeAccount || incoming.length === 0) return

      if (chats) {
        for (const [id, chat] of chats.entries()) {
          chatMapRef.current.set(id, chat)
        }
      }

      const merged = upsertCachedGroups(activeAccount.id, incoming)
      allGroupsRef.current = merged.groups
      setAllGroups(merged.groups)
      setCacheUpdatedAt(merged.updatedAt)
    },
    [activeAccount],
  )

  const handleLookupSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeAccount) return
    const trimmed = lookupInput.trim()
    if (!trimmed) {
      setLookupError('Enter a @username, group ID, or Telegram message link.')
      return
    }

    lookupAbortRef.current?.abort()
    const controller = new AbortController()
    lookupAbortRef.current = controller

    setLookupLoading(true)
    setLookupError(null)
    setFloodWaitLabel('Opening that group')

    try {
      const client = await getActiveClient()
      const found = await lookupGroupByInput(client, trimmed, {
        cachedGroups: allGroupsRef.current,
        signal: controller.signal,
        onFloodWait: (seconds) => {
          if (!controller.signal.aborted) {
            setFloodWaitSeconds(seconds)
          }
        },
      })

      if (controller.signal.aborted) return

      const chatMap = found.chat ? new Map([[found.group.id, found.chat]]) : undefined
      mergeIntoCacheAndState([found.group], chatMap)
      setSelectedGroup(found.group)
    } catch (err) {
      if (!isAbortError(err, controller.signal)) {
        setLookupError(friendlyTelegramError(err))
      }
    } finally {
      if (!controller.signal.aborted) {
        setLookupLoading(false)
        setFloodWaitSeconds(0)
        setFloodWaitLabel(undefined)
      }
    }
  }

  const handleLoadAndCacheGroups = useCallback(async () => {
    if (!activeAccount) return

    listAbortRef.current?.abort()
    const controller = new AbortController()
    listAbortRef.current = controller

    setLoadingList(true)
    setListPhase('active')
    setListStats(null)
    setListError(null)
    setSearchResults(null)
    setSearchSubmittedQuery('')
    setFloodWaitLabel('Loading your group list')

    const seenIds = new Set<number>()
    const liveGroups: EligibleGroup[] = []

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
        onProgress: (batch, phase, stats, dialogs) => {
          if (controller.signal.aborted) return
          setListPhase(phase)
          setListStats({
            ...stats,
            totalKnownDialogs: Math.max(
              counts.totalCount,
              stats.totalKnownDialogs ?? 0,
              stats.scannedTotal,
            ),
          })

          for (const g of batch) {
            if (!seenIds.has(g.id)) {
              seenIds.add(g.id)
              liveGroups.push(g)
            } else {
              const idx = liveGroups.findIndex((item) => item.id === g.id)
              if (idx !== -1) liveGroups[idx] = g
            }
          }

          // Merge with any previously looked-up groups not yet seen in this scan
          const mergedMap = new Map<number, EligibleGroup>()
          for (const g of liveGroups) mergedMap.set(g.id, g)
          for (const prev of allGroupsRef.current) {
            if (!mergedMap.has(prev.id)) {
              mergedMap.set(prev.id, prev)
            }
          }
          const combined = Array.from(mergedMap.values())
          allGroupsRef.current = combined
          setAllGroups(combined)
          const savedAt = saveCachedGroups(activeAccount.id, combined)
          saveCachedDialogs(activeAccount.id, dialogs)
          setCacheUpdatedAt(savedAt)
        },
      })

      if (!controller.signal.aborted) {
        for (const [id, chat] of result.chatById.entries()) {
          chatMapRef.current.set(id, chat)
        }
        allGroupsRef.current = result.groups
        setAllGroups(result.groups)
        setListStats(result.stats)
        const savedAt = saveCachedGroups(activeAccount.id, result.groups)
        saveCachedDialogs(activeAccount.id, result.dialogs)
        setCacheUpdatedAt(savedAt)
      }
    } catch (err) {
      if (!isAbortError(err, controller.signal)) {
        setListError(friendlyTelegramError(err))
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoadingList(false)
        setListPhase(null)
        setFloodWaitSeconds(0)
        setFloodWaitLabel(undefined)
      }
    }
  }, [activeAccount, getActiveClient])

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeAccount) return

    const trimmed = searchQuery.trim()
    if (!trimmed) {
      setSearchResults(null)
      setSearchSubmittedQuery('')
      return
    }

    searchAbortRef.current?.abort()
    const controller = new AbortController()
    searchAbortRef.current = controller

    setSearchLoading(true)
    setListError(null)
    setFloodWaitLabel(`Searching "${trimmed}"`)

    try {
      const client = await getActiveClient()
      const res = await searchGroupsOnTelegram(client, trimmed, {
        cachedGroups: allGroupsRef.current,
        signal: controller.signal,
        onFloodWait: (seconds) => {
          if (!controller.signal.aborted) {
            setFloodWaitSeconds(seconds)
          }
        },
      })

      if (controller.signal.aborted) return

      mergeIntoCacheAndState(res.groups, res.chatById)
      setSearchResults(res.groups)
      setSearchSubmittedQuery(trimmed)
    } catch (err) {
      if (!isAbortError(err, controller.signal)) {
        setListError(friendlyTelegramError(err))
      }
    } finally {
      if (!controller.signal.aborted) {
        setSearchLoading(false)
        setFloodWaitSeconds(0)
        setFloodWaitLabel(undefined)
      }
    }
  }

  // Pure client-side filtering & sorting over ref/state cache — zero network calls when switching tabs!
  const displayedGroups = useMemo(() => {
    const baseList =
      searchResults !== null
        ? searchResults
        : allGroups.filter((g) => matchesGroupSearch(g, searchQuery))

    const filtered = baseList.filter((group) => {
      if (typeFilter === 'active') return !group.isArchived
      if (typeFilter === 'group' || typeFilter === 'supergroup' || typeFilter === 'forum') {
        return group.kind === typeFilter
      }
      return true
    })

    if (sentSort === 'default') return filtered

    return [...filtered].sort((a, b) => {
      const aCount = sentCounts[a.id]
      const bCount = sentCounts[b.id]
      if (aCount === undefined && bCount === undefined) return 0
      if (aCount === undefined) return 1
      if (bCount === undefined) return -1
      return sentSort === 'desc' ? bCount - aCount : aCount - bCount
    })
  }, [allGroups, searchQuery, searchResults, sentCounts, sentSort, typeFilter])

  const handleSentCountUpdated = useCallback(
    (groupId: number, count: number) => {
      if (!activeAccount) return
      setSentCounts((prev) => {
        const next = { ...prev, [groupId]: count }
        saveCachedSentCounts(activeAccount.id, next)
        return next
      })
    },
    [activeAccount],
  )

  const handleFetchSentCounts = useCallback(async () => {
    if (!activeAccount || displayedGroups.length === 0) return

    sentCountAbortRef.current?.abort()
    const controller = new AbortController()
    sentCountAbortRef.current = controller

    const targets = [...displayedGroups]
    setListError(null)
    setSentSort('desc')
    setFetchingSentCounts({ processed: 0, total: targets.length })
    setFloodWaitLabel('Fetching your sent message counts')

    try {
      const client = await getActiveClient()
      for (let i = 0; i < targets.length; i++) {
        if (controller.signal.aborted) break
        const group = targets[i]
        try {
          const count = await fetchOwnMessageCount(client, group.id, {
            signal: controller.signal,
            onFloodWait: (seconds) => {
              if (!controller.signal.aborted) {
                setFloodWaitSeconds(seconds)
              }
            },
          })
          if (!controller.signal.aborted) {
            setFloodWaitSeconds(0)
            handleSentCountUpdated(group.id, count)
          }
        } catch (err) {
          if (isAbortError(err, controller.signal)) throw err
        }

        if (!controller.signal.aborted) {
          setFetchingSentCounts({ processed: i + 1, total: targets.length })
          if (i + 1 < targets.length) {
            await sleepWithSignal(250, controller.signal)
          }
        }
      }
    } catch (err) {
      if (!isAbortError(err, controller.signal)) {
        setListError(friendlyTelegramError(err))
      }
    } finally {
      if (!controller.signal.aborted) {
        setFetchingSentCounts(null)
        setFloodWaitSeconds(0)
        setFloodWaitLabel(undefined)
      }
    }
  }, [activeAccount, displayedGroups, getActiveClient, handleSentCountUpdated])

  // Lazily hydrate avatars for visible groups (never counting messages here)
  useEffect(() => {
    if (!activeAccount || displayedGroups.length === 0) return

    let cancelled = false
    const toFetch = displayedGroups
      .filter((g) => g.hasPhoto && !avatarRequestedRef.current.has(g.id))
      .slice(0, 24)

    if (toFetch.length === 0) return

    void (async () => {
      const cached = await getCachedAvatarUrls(
        activeAccount.id,
        toFetch.map((g) => `chat:${g.id}`),
      )
      if (cancelled) return

      const cachedUpdates: Record<number, string> = {}
      const missing: typeof toFetch = []
      for (const group of toFetch) {
        const cachedUrl = cached[`chat:${group.id}`]
        if (cachedUrl) {
          avatarRequestedRef.current.add(group.id)
          cachedUpdates[group.id] = cachedUrl
        } else {
          missing.push(group)
        }
      }
      if (Object.keys(cachedUpdates).length > 0) {
        setGroupAvatars((prev) => ({ ...prev, ...cachedUpdates }))
      }

      if (missing.length === 0) return

      try {
        const client = await getActiveClient()
        for (const group of missing) {
          if (cancelled) break
          const chatOrId = chatMapRef.current.get(group.id) ?? group.id
          avatarRequestedRef.current.add(group.id)
          const url = await fetchGroupAvatarUrl(activeAccount.id, client, chatOrId)
          if (url && !cancelled) {
            setGroupAvatars((prev) => ({ ...prev, [group.id]: url }))
          }
        }
      } catch {
        // Thumbnails remain gracefully displayed
      }
    })()

    return () => {
      cancelled = true
    }
  }, [activeAccount, displayedGroups, getActiveClient])

  if (!activeAccount) {
    return <Navigate to="/login?next=/delete-all-in-group" replace />
  }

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
          Delete All My Messages in a Group
        </h1>
        <p className="text-sm text-zinc-400">
          Groups only (DMs, bots, and broadcast channels are excluded). Deletions apply for everyone.
        </p>
      </div>

      {/* Section 1: Direct Group Lookup */}
      <section className="rounded-3xl border border-zinc-800 bg-zinc-900 p-4 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-400">
            <Link2 className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-xl text-zinc-50 sm:text-2xl">
              Quick lookup by link, @username, or ID
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Already know the group? Paste a message link like{' '}
              <code className="rounded bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-200">
                https://t.me/c/1234/345
              </code>{' '}
              or{' '}
              <code className="rounded bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-200">
                https://t.me/groupname/345
              </code>
              , a <code className="rounded bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-200">@username</code>, or a group ID.
            </p>
          </div>
        </div>

        <form onSubmit={handleLookupSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={lookupInput}
            onChange={(e) => {
              setLookupInput(e.target.value)
              if (lookupError) setLookupError(null)
            }}
            disabled={lookupLoading}
            placeholder="@username, -1001234 or 1234, or https://t.me/c/1234/345"
            className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={lookupLoading || !lookupInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {lookupLoading ? (
              <>
                <DashRing className="size-4" />
                <span>Looking up...</span>
              </>
            ) : (
              <>
                <Compass className="size-4" />
                <span>Look up group</span>
              </>
            )}
          </button>
        </form>

        {lookupError && (
          <p className="mt-2.5 text-xs font-medium text-red-400 sm:text-sm">{lookupError}</p>
        )}
      </section>

      {/* Section 2: Browse / Cache / Search Group List */}
      <section className="space-y-4">
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-heading text-xl text-zinc-50">Your group list</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                {loadingList
                  ? `Scanning ${listPhase === 'archived' ? 'archived' : 'active'} chats (${allGroups.length} group${allGroups.length === 1 ? '' : 's'} found so far)...`
                  : allGroups.length > 0
                    ? `Cached ${allGroups.length} group${allGroups.length === 1 ? '' : 's'} on this browser${cacheUpdatedAt ? ` · Updated ${formatCachedTime(cacheUpdatedAt)}` : ''}.`
                    : 'Load and cache your active & archived groups once so you can filter them instantly anytime.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(loadingList || fetchingSentCounts) && (
                <button
                  type="button"
                  onClick={() => {
                    listAbortRef.current?.abort()
                    sentCountAbortRef.current?.abort()
                    setFetchingSentCounts(null)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
                >
                  <Square className="size-3.5 text-red-400" />
                  <span>Stop</span>
                </button>
              )}

              {displayedGroups.length > 0 && (
                <button
                  type="button"
                  disabled={loadingList || Boolean(fetchingSentCounts)}
                  onClick={() => void handleFetchSentCounts()}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50 sm:text-sm"
                >
                  {fetchingSentCounts ? (
                    <DashRing className="size-4 text-blue-400" />
                  ) : (
                    <BarChart3 className="size-4 text-blue-400" />
                  )}
                  <span>Fetch/Refetch sent message count</span>
                </button>
              )}

              <button
                type="button"
                disabled={loadingList || Boolean(fetchingSentCounts)}
                onClick={() => void handleLoadAndCacheGroups()}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-800 disabled:opacity-50 sm:text-sm"
              >
                {loadingList ? (
                  <DashRing className="size-4 text-blue-400" />
                ) : allGroups.length > 0 ? (
                  <RefreshCw className="size-4 text-blue-400" />
                ) : (
                  <FolderSync className="size-4 text-blue-400" />
                )}
                <span>
                  {allGroups.length > 0 ? 'Refresh & cache list' : 'Load & cache my groups'}
                </span>
              </button>
            </div>
          </div>

          {fetchingSentCounts && (
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
              <ProgressBar
                value={fetchingSentCounts.processed}
                max={Math.max(fetchingSentCounts.total, 1)}
                label="Fetching your sent message counts..."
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
                  Ignored:{' '}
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
                  {listStats.ignoredOther > 0 && (
                    <>
                      {' · '}
                      <span className="font-medium text-zinc-200">
                        {listStats.ignoredOther.toLocaleString()} other
                      </span>
                    </>
                  )}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Search + Filter Controls */}
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                placeholder="Search by name, @username, or full/partial group ID..."
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value
                  setSearchQuery(val)
                  if (!val.trim() && searchResults !== null) {
                    setSearchResults(null)
                    setSearchSubmittedQuery('')
                  }
                }}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={searchLoading || !searchQuery.trim()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial sm:text-sm"
              >
                {searchLoading ? <DashRing className="size-4" /> : <Search className="size-4" />}
                <span>Search</span>
              </button>

              {searchResults !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setSearchResults(null)
                    setSearchSubmittedQuery('')
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800"
                >
                  <X className="size-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'All (incl. archived)' },
                  { id: 'active', label: 'All except archived' },
                  { id: 'supergroup', label: 'Supergroups' },
                  { id: 'forum', label: 'Forums' },
                  { id: 'group', label: 'Basic' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTypeFilter(item.id)}
                  className={cn(
                    'rounded-xl px-3 py-1.5 text-xs font-semibold transition',
                    typeFilter === item.id
                      ? 'bg-blue-600 text-white'
                      : 'border border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setSentSort((prev) =>
                  prev === 'desc' ? 'asc' : prev === 'asc' ? 'default' : 'desc',
                )
              }
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition',
                sentSort !== 'default'
                  ? 'border-blue-500/60 bg-blue-500/15 text-blue-300'
                  : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800',
              )}
            >
              {sentSort === 'asc' ? (
                <ArrowUpNarrowWide className="size-3.5 text-blue-400" />
              ) : (
                <ArrowDownWideNarrow className="size-3.5 text-blue-400" />
              )}
              <span>
                {sentSort === 'desc'
                  ? 'Sent: High to Low'
                  : sentSort === 'asc'
                    ? 'Sent: Low to High'
                    : 'Sort by sent count'}
              </span>
            </button>
          </div>
        </div>

        {listError && (
          <div className="rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-100">
            {listError}
          </div>
        )}

        {searchResults !== null && (
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              Showing {displayedGroups.length} result{displayedGroups.length === 1 ? '' : 's'} for{' '}
              <strong className="text-zinc-100">“{searchSubmittedQuery}”</strong>
            </span>
          </div>
        )}

        {/* Group Cards / States */}
        {loadingList && allGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-zinc-800 bg-zinc-900 py-16 text-center">
            <DashRing className="size-10 text-blue-500" />
            <div>
              <p className="text-base font-semibold text-zinc-100">Loading your Telegram groups...</p>
              <p className="mt-1 text-sm text-zinc-400">
                Groups will appear here as they load and save locally.
              </p>
            </div>
          </div>
        ) : displayedGroups.length === 0 ? (
          <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-8 text-center sm:p-12">
            <p className="font-heading text-2xl text-zinc-50">
              {allGroups.length === 0 && searchResults === null
                ? 'No cached groups yet'
                : 'No matching groups found'}
            </p>
            <p className="mt-2 text-sm text-zinc-400">
              {allGroups.length === 0 && searchResults === null
                ? 'Use quick lookup above for a specific group, or click "Load & cache my groups" to list all your active and archived groups.'
                : 'Try another search, clear filters, or run Search to query Telegram directly.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {searchResults === null && (
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>
                  Showing {displayedGroups.length} of {allGroups.length} cached group
                  {allGroups.length === 1 ? '' : 's'}
                </span>
                {loadingList && (
                  <span className="inline-flex items-center gap-1.5 text-zinc-400">
                    <DashRing className="size-3.5 text-blue-400" />
                    Scanning {listPhase === 'archived' ? 'archived' : 'active'} groups...
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {displayedGroups.map((group) => (
                <GroupCard
                  key={group.id}
                  group={group}
                  avatarUrl={groupAvatars[group.id]}
                  sentCount={sentCounts[group.id]}
                  onSelect={(g) => setSelectedGroup(g)}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {selectedGroup && (
        <GroupMemoModal
          group={selectedGroup}
          avatarUrl={groupAvatars[selectedGroup.id]}
          getClient={getActiveClient}
          onSentCountUpdated={handleSentCountUpdated}
          onClose={() => setSelectedGroup(null)}
        />
      )}

      <FloodWaitToast
        secondsRemaining={floodWaitSeconds}
        contextLabel={floodWaitLabel}
        onStop={cancelOngoingNetwork}
      />
    </div>
  )
}
