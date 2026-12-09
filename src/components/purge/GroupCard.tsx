import type { EligibleGroup, GroupKind } from '../../telegram/types'
import { Archive, MessageSquare, MessagesSquare, Users } from 'lucide-react'
import { formatCount } from '../../lib/utils'
import { Avatar } from '../ui/Avatar'

interface GroupCardProps {
  group: EligibleGroup
  avatarUrl?: string | null
  sentCount?: number | null
  onSelect: (group: EligibleGroup) => void
}

const KIND_LABELS: Record<GroupKind, string> = {
  group: 'Basic Group',
  supergroup: 'Supergroup',
  forum: 'Forum',
}

export function GroupCard({ group, avatarUrl, sentCount, onSelect }: GroupCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(group)}
      className="group flex w-full min-w-0 max-w-full items-center gap-3 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 text-left transition duration-150 hover:-translate-y-0.5 hover:border-zinc-700 hover:bg-zinc-800/70 focus:outline-none focus:ring-2 focus:ring-blue-500/60 sm:gap-4 sm:p-4"
    >
      <Avatar
        name={group.title}
        src={avatarUrl}
        size="md"
      />

      <div className="min-w-0 flex-1 overflow-hidden">
        <h3 className="truncate font-heading text-base leading-snug text-zinc-50 group-hover:text-white sm:text-lg">
          {group.title}
        </h3>

        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-zinc-400">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 font-medium text-zinc-200">
            {group.kind === 'forum' ? (
              <MessagesSquare className="size-3 text-blue-400" />
            ) : (
              <MessageSquare className="size-3 text-blue-400" />
            )}
            {KIND_LABELS[group.kind]}
          </span>

          {group.isArchived && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 font-medium text-amber-300">
              <Archive className="size-3" />
              Archived
            </span>
          )}

          {group.membersCount !== null && (
            <span className="inline-flex shrink-0 items-center gap-1 text-zinc-400">
              <Users className="size-3" />
              {formatCount(group.membersCount)}
            </span>
          )}

          {typeof sentCount === 'number' && (
            <span className="inline-flex shrink-0 items-center rounded-full border border-blue-500/35 bg-blue-500/15 px-2 py-0.5 font-semibold tabular-nums text-blue-300">
              {formatCount(sentCount)} sent
            </span>
          )}

          {group.username && (
            <span className="max-w-full truncate text-zinc-400">@{group.username}</span>
          )}
        </div>
      </div>

      <span className="shrink-0 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition group-hover:border-blue-500 group-hover:bg-blue-600 group-hover:text-white sm:px-3">
        Open
      </span>
    </button>
  )
}
