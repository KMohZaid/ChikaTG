import type { Chat } from '@mtcute/web'
import {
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
import { useAccounts } from '../context/AccountContext'
import { cn, friendlyTelegramError } from '../lib/utils'
import { isAbortError } from '../telegram/flood-wait'
import {
  loadCachedGroups,
  saveCachedGroups,
  upsertCachedGroups,
} from '../telegram/group-cache'
import {
  fetchAllGroupsResumable,
  fetchGroupAvatarUrl,
  lookupGroupByInput,
  matchesGroupSearch,
  searchGroupsOnTelegram,
} from '../telegram/groups'
import type { EligibleGroup, GroupKind } from '../telegram/types'

type TypeFilter = 'all' | 'active' | GroupKind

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

  const [allGroups, setAllGroups] = useState<EligibleGroup[]>([])
  const [cacheUpdatedAt, setCacheUpdatedAt] = useState<number | null>(null)
  const [groupAvatars, setGroupAvatars] = useState<Record<number, string>>({})

  const [lookupInput, setLookupInput] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)

  const [loadingList, setLoadingList] = useState(false)
  const [listPhase, setListPhase] = useState<'active' | 'archived' | null>(null)
  const [listError, setListError] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchResults, setSearchResults] = useState<EligibleGroup[] | null>(null)
  const [searchSubmittedQuery, setSearchSubmittedQuery] = useState('')

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [selectedGroup, setSelectedGroup] = useState<EligibleGroup | null>(null)

  const [floodWaitSeconds, setFloodWaitSeconds] = useState(0)
  const [floodWaitLabel, setFloodWaitLabel] = useState<string | undefined>(undefined)

  const cancelOngoingNetwork = useCallback(() => {
    listAbortRef.current?.abort()
    searchAbortRef.current?.abort()
    lookupAbortRef.current?.abort()
    setFloodWaitSeconds(0)
    setFloodWaitLabel(undefined)
  }, [])

  // Hydrate instantly from browser cache whenever the active Account changes (no auto-fetch)
  useEffect(() => {
    cancelOngoingNetwork()
    setSelectedGroup(null)
    setLookupError(null)
    setListError(null)
    setSearchResults(null)
    setSearchSubmittedQuery('')
    setGroupAvatars({})
    chatMapRef.current = new Map()
    avatarRequestedRef.current = new Set()

    if (!activeAccount) {
      allGroupsRef.current = []
      setAllGroups([])
      setCacheUpdatedAt(null)
      return
    }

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
    setListError(null)
    setSearchResults(null)
    setSearchSubmittedQuery('')
    setFloodWaitLabel('Loading your group list')

    const seenIds = new Set<number>()
    const liveGroups: EligibleGroup[] = []

    try {
      const client = await getActiveClient()
      const result = await fetchAllGroupsResumable(client, {
        signal: controller.signal,
        onFloodWait: (seconds) => {
          if (!controller.signal.aborted) {
            setFloodWaitSeconds(seconds)
          }
        },
        onProgress: (batch, phase) => {
          if (controller.signal.aborted) return
          setListPhase(phase)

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
          setCacheUpdatedAt(savedAt)
        },
      })

      if (!controller.signal.aborted) {
        for (const [id, chat] of result.chatById.entries()) {
          chatMapRef.current.set(id, chat)
        }
        allGroupsRef.current = result.groups
        setAllGroups(result.groups)
        const savedAt = saveCachedGroups(activeAccount.id, result.groups)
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

  // Pure client-side filtering over ref/state cache — zero network calls when switching tabs!
  const displayedGroups = useMemo(() => {
    const baseList =
      searchResults !== null
        ? searchResults
        : allGroups.filter((g) => matchesGroupSearch(g, searchQuery))

    return baseList.filter((group) => {
      if (typeFilter === 'active') return !group.isArchived
      if (typeFilter === 'group' || typeFilter === 'supergroup' || typeFilter === 'forum') {
        return group.kind === typeFilter
      }
      return true
    })
  }, [allGroups, searchQuery, searchResults, typeFilter])

  // Lazily hydrate avatars for visible groups (never counting messages here)
  useEffect(() => {
    if (!activeAccount || displayedGroups.length === 0) return

    let cancelled = false
    const toFetch = displayedGroups
      .filter((g) => g.hasPhoto && !avatarRequestedRef.current.has(g.id))
      .slice(0, 24)

    if (toFetch.length === 0) return

    void (async () => {
      try {
        const client = await getActiveClient()
        for (const group of toFetch) {
          if (cancelled) break
          const chat = chatMapRef.current.get(group.id)
          if (!chat) continue
          avatarRequestedRef.current.add(group.id)
          const url = await fetchGroupAvatarUrl(activeAccount.id, client, chat)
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
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-accent-500/40 bg-accent-100/60 px-4 py-3 text-sm text-text-950">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShieldAlert className="size-4 shrink-0 text-accent-500" />
            <span className="break-words">{authAlert}</span>
          </div>
          <button
            type="button"
            onClick={clearAuthAlert}
            className="shrink-0 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="space-y-1.5">
        <h1 className="font-heading text-2xl text-text-950 sm:text-4xl">
          Delete All My Messages in a Group
        </h1>
        <p className="text-sm text-text-700">
          Groups only (DMs, bots, and broadcast channels are excluded). Deletions apply for everyone.
        </p>
      </div>

      {/* Section 1: Direct Group Lookup */}
      <section className="rounded-3xl border border-primary-300/25 bg-background-100 p-4 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-500/15 text-accent-500">
            <Link2 className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-xl text-text-950 sm:text-2xl">
              Quick lookup by link, @username, or ID
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-text-700 sm:text-sm">
              Already know the group? Paste a message link like{' '}
              <code className="rounded bg-background-50 px-1.5 py-0.5 text-[11px] text-text-900">
                https://t.me/c/1234/345
              </code>{' '}
              or{' '}
              <code className="rounded bg-background-50 px-1.5 py-0.5 text-[11px] text-text-900">
                https://t.me/groupname/345
              </code>
              , a <code className="rounded bg-background-50 px-1.5 py-0.5 text-[11px] text-text-900">@username</code>, or a group ID.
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
            className="min-w-0 flex-1 rounded-xl border border-primary-300/30 bg-background-50 px-3.5 py-2.5 text-sm text-text-950 placeholder:text-text-500 focus:border-accent-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={lookupLoading || !lookupInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-[#f5f0f0] shadow-sm transition hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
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
          <p className="mt-2.5 text-xs font-medium text-accent-500 sm:text-sm">{lookupError}</p>
        )}
      </section>

      {/* Section 2: Browse / Cache / Search Group List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary-300/20 bg-background-100 p-4">
          <div className="min-w-0">
            <h2 className="font-heading text-xl text-text-950">Your group list</h2>
            <p className="mt-0.5 text-xs text-text-700">
              {loadingList
                ? `Loading ${listPhase === 'archived' ? 'archived' : 'active'} groups (${allGroups.length} found so far)...`
                : allGroups.length > 0
                  ? `Cached ${allGroups.length} group${allGroups.length === 1 ? '' : 's'} on this browser${cacheUpdatedAt ? ` · Updated ${formatCachedTime(cacheUpdatedAt)}` : ''}.`
                  : 'Load and cache your active & archived groups once so you can filter them instantly anytime.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {loadingList && (
              <button
                type="button"
                onClick={() => listAbortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary-300/35 bg-background-50 px-3.5 py-2 text-xs font-semibold text-text-900 transition hover:bg-background-200/70"
              >
                <Square className="size-3.5 text-accent-500" />
                <span>Stop</span>
              </button>
            )}

            <button
              type="button"
              disabled={loadingList}
              onClick={() => void handleLoadAndCacheGroups()}
              className="inline-flex items-center gap-2 rounded-xl border border-primary-300/35 bg-background-50 px-4 py-2 text-xs font-semibold text-text-950 transition hover:bg-background-200/70 disabled:opacity-50 sm:text-sm"
            >
              {loadingList ? (
                <DashRing className="size-4 text-accent-500" />
              ) : allGroups.length > 0 ? (
                <RefreshCw className="size-4 text-primary-500" />
              ) : (
                <FolderSync className="size-4 text-accent-500" />
              )}
              <span>
                {allGroups.length > 0 ? 'Refresh & cache list' : 'Load & cache my groups'}
              </span>
            </button>
          </div>
        </div>

        {/* Search + Filter Controls */}
        <div className="space-y-3 rounded-2xl border border-primary-300/20 bg-background-100 p-4">
          <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-500" />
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
                className="w-full rounded-xl border border-primary-300/25 bg-background-50 py-2 pl-10 pr-4 text-sm text-text-950 placeholder:text-text-500 focus:border-accent-500 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={searchLoading || !searchQuery.trim()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2 text-xs font-semibold text-[#f5f0f0] transition hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial sm:text-sm"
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
                  className="inline-flex items-center gap-1 rounded-xl border border-primary-300/30 bg-background-50 px-3 py-2 text-xs font-semibold text-text-800 transition hover:bg-background-200/70"
                >
                  <X className="size-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </form>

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
                    ? 'bg-accent-500 text-[#f5f0f0]'
                    : 'border border-primary-300/25 bg-background-50 text-text-800 hover:bg-background-200/60',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {listError && (
          <div className="rounded-2xl border border-accent-500/40 bg-accent-100/50 px-4 py-3 text-sm text-text-950">
            {listError}
          </div>
        )}

        {searchResults !== null && (
          <div className="flex items-center justify-between text-xs text-text-700">
            <span>
              Showing {displayedGroups.length} result{displayedGroups.length === 1 ? '' : 's'} for{' '}
              <strong className="text-text-950">“{searchSubmittedQuery}”</strong>
            </span>
          </div>
        )}

        {/* Group Cards / States */}
        {loadingList && allGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-primary-300/20 bg-background-100 py-16 text-center">
            <DashRing className="size-10 text-accent-500" />
            <div>
              <p className="text-base font-semibold text-text-950">Loading your Telegram groups...</p>
              <p className="mt-1 text-sm text-text-700">
                Groups will appear here as they load and save locally.
              </p>
            </div>
          </div>
        ) : displayedGroups.length === 0 ? (
          <div className="rounded-3xl border border-primary-300/20 bg-background-100 p-8 text-center sm:p-12">
            <p className="font-heading text-2xl text-text-950">
              {allGroups.length === 0 && searchResults === null
                ? 'No cached groups yet'
                : 'No matching groups found'}
            </p>
            <p className="mt-2 text-sm text-text-700">
              {allGroups.length === 0 && searchResults === null
                ? 'Use quick lookup above for a specific group, or click "Load & cache my groups" to list all your active and archived groups.'
                : 'Try another search, clear filters, or run Search to query Telegram directly.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {searchResults === null && (
              <div className="flex items-center justify-between text-xs text-text-600">
                <span>
                  Showing {displayedGroups.length} of {allGroups.length} cached group
                  {allGroups.length === 1 ? '' : 's'}
                </span>
                {loadingList && (
                  <span className="inline-flex items-center gap-1.5 text-text-700">
                    <DashRing className="size-3.5 text-accent-500" />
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
