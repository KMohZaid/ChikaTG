import type { Chat } from '@mtcute/web'
import { Archive, RefreshCw, Search, ShieldAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { DashRing } from '../components/loading-ui/DashRing'
import { GroupCard } from '../components/purge/GroupCard'
import { GroupMemoModal } from '../components/purge/GroupMemoModal'
import { useAccounts } from '../context/AccountContext'
import { cn, friendlyTelegramError } from '../lib/utils'
import { fetchEligibleGroups, fetchGroupAvatarUrl } from '../telegram/groups'
import type { EligibleGroup, GroupKind } from '../telegram/types'

type TypeFilter = 'all' | GroupKind

export function DeleteAllInGroupPage() {
  const { activeAccount, authAlert, clearAuthAlert, getActiveClient } = useAccounts()

  const [groups, setGroups] = useState<EligibleGroup[]>([])
  const [groupAvatars, setGroupAvatars] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [includeArchived, setIncludeArchived] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState<EligibleGroup | null>(null)

  const chatMapRef = useRef<Map<number, Chat>>(new Map())
  const avatarRequestedRef = useRef<Set<number>>(new Set())
  const loadAbortRef = useRef<AbortController | null>(null)

  const loadGroups = useCallback(async () => {
    if (!activeAccount) return

    loadAbortRef.current?.abort()
    const controller = new AbortController()
    loadAbortRef.current = controller

    setLoading(true)
    setError(null)
    setSelectedGroup(null)
    setGroups([])
    setGroupAvatars({})
    chatMapRef.current = new Map()
    avatarRequestedRef.current = new Set()

    try {
      const client = await getActiveClient()
      const result = await fetchEligibleGroups(client, {
        includeArchived,
        signal: controller.signal,
        onBatch: (batch) => {
          if (!controller.signal.aborted) {
            setGroups(batch)
          }
        },
      })
      if (!controller.signal.aborted) {
        chatMapRef.current = result.chatById
        setGroups(result.groups)
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(friendlyTelegramError(err))
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false)
      }
    }
  }, [activeAccount, getActiveClient, includeArchived])

  useEffect(() => {
    void loadGroups()
    return () => {
      loadAbortRef.current?.abort()
    }
  }, [loadGroups])

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return groups.filter((group) => {
      if (typeFilter !== 'all' && group.kind !== typeFilter) return false
      if (!query) return true
      return (
        group.title.toLowerCase().includes(query) ||
        (group.username?.toLowerCase().includes(query) ?? false)
      )
    })
  }, [groups, searchQuery, typeFilter])

  // Lazily hydrate avatars for visible filtered groups (never counting messages here)
  useEffect(() => {
    if (!activeAccount || filteredGroups.length === 0) return

    let cancelled = false
    const toFetch = filteredGroups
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
  }, [activeAccount, filteredGroups, getActiveClient])

  if (!activeAccount) {
    return <Navigate to="/login?next=/delete-all-in-group" replace />
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      {authAlert && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-accent-500/40 bg-accent-100/60 px-4 py-3 text-sm text-text-950">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="size-4 shrink-0 text-accent-500" />
            <span>{authAlert}</span>
          </div>
          <button
            type="button"
            onClick={clearAuthAlert}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl text-text-950 sm:text-4xl">
            Delete All My Messages in a Group
          </h1>
          <p className="mt-1.5 text-sm text-text-700">
            Showing your groups only (private DMs, bots, and broadcast channels are excluded). Click any group to see your message count and wipe your messages for everyone.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadGroups()}
          className="inline-flex items-center gap-2 rounded-xl border border-primary-300/30 bg-background-100 px-4 py-2 text-sm font-semibold text-text-950 transition hover:bg-background-200/70 disabled:opacity-50"
        >
          <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
          <span>Refresh list</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-primary-300/20 bg-background-100 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-500" />
          <input
            type="search"
            placeholder="Search groups by name or @username..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-primary-300/25 bg-background-50 py-2 pl-10 pr-4 text-sm text-text-950 placeholder:text-text-500 focus:border-accent-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'All' },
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

          <button
            type="button"
            aria-pressed={includeArchived}
            onClick={() => setIncludeArchived((prev) => !prev)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition',
              includeArchived
                ? 'bg-secondary-500 text-[#f5f0f0]'
                : 'border border-primary-300/25 bg-background-50 text-text-800 hover:bg-background-200/60',
            )}
          >
            <Archive className="size-3.5" />
            <span>Include archived</span>
          </button>
        </div>
      </div>

      {/* Loading / Error / List */}
      {loading && groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-primary-300/20 bg-background-100 py-20 text-center">
          <DashRing className="size-10 text-accent-500" />
          <div>
            <p className="text-base font-semibold text-text-950">Loading your Telegram groups...</p>
            <p className="mt-1 text-sm text-text-700">
              Signing in as {activeAccount.name} and fetching your group list.
            </p>
          </div>
        </div>
      ) : error ? (
        <div className="space-y-4 rounded-3xl border border-accent-500/40 bg-accent-100/50 p-8 text-center">
          <p className="text-base font-semibold text-text-950">{error}</p>
          <button
            type="button"
            onClick={() => void loadGroups()}
            className="rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-[#f5f0f0] hover:bg-accent-600"
          >
            Try again
          </button>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="rounded-3xl border border-primary-300/20 bg-background-100 p-12 text-center">
          <p className="font-heading text-2xl text-text-950">No matching groups found</p>
          <p className="mt-2 text-sm text-text-700">
            {searchQuery || typeFilter !== 'all'
              ? 'Try clearing your search or switching filters.'
              : includeArchived
                ? 'This account is not a member of any groups yet.'
                : 'No active groups found. Try turning on "Include archived" above.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-text-600">
            <span>
              Showing {filteredGroups.length} group{filteredGroups.length === 1 ? '' : 's'}
            </span>
            {loading && (
              <span className="inline-flex items-center gap-1.5 text-text-700">
                <DashRing className="size-3.5 text-accent-500" />
                Still loading older groups...
              </span>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {filteredGroups.map((group) => (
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

      {selectedGroup && (
        <GroupMemoModal
          group={selectedGroup}
          avatarUrl={groupAvatars[selectedGroup.id]}
          getClient={getActiveClient}
          onClose={() => setSelectedGroup(null)}
        />
      )}
    </div>
  )
}
