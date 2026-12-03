import type { EligibleGroup, GroupKind } from '../../telegram/types'
import { Archive, MessageSquare, MessagesSquare, Users } from 'lucide-react'
import { formatCount } from '../../lib/utils'
import { Avatar } from '../ui/Avatar'

interface GroupCardProps {
  group: EligibleGroup
  avatarUrl?: string | null
  onSelect: (group: EligibleGroup) => void
}

const KIND_LABELS: Record<GroupKind, string> = {
  group: 'Basic Group',
  supergroup: 'Supergroup',
  forum: 'Forum',
}

export function GroupCard({ group, avatarUrl, onSelect }: GroupCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(group)}
      className="group flex w-full min-w-0 max-w-full items-center gap-3 overflow-hidden rounded-2xl border border-primary-300/20 bg-background-100 p-3.5 text-left transition duration-150 hover:-translate-y-0.5 hover:border-primary-300/50 hover:bg-background-200/45 focus:outline-none focus:ring-2 focus:ring-accent-500/60 sm:gap-4 sm:p-4"
    >
      <Avatar
        name={group.title}
        src={avatarUrl}
        thumbSrc={group.thumbDataUrl}
        size="md"
      />

      <div className="min-w-0 flex-1 overflow-hidden">
        <h3 className="truncate font-heading text-base leading-snug text-text-950 group-hover:text-primary-800 sm:text-lg">
          {group.title}
        </h3>

        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-text-700">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-100 px-2 py-0.5 font-medium text-text-900">
            {group.kind === 'forum' ? (
              <MessagesSquare className="size-3 text-accent-500" />
            ) : (
              <MessageSquare className="size-3 text-primary-600" />
            )}
            {KIND_LABELS[group.kind]}
          </span>

          {group.isArchived && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300">
              <Archive className="size-3" />
              Archived
            </span>
          )}

          {group.membersCount !== null && (
            <span className="inline-flex shrink-0 items-center gap-1 text-text-600">
              <Users className="size-3" />
              {formatCount(group.membersCount)}
            </span>
          )}

          {group.username && (
            <span className="max-w-full truncate text-text-600">@{group.username}</span>
          )}
        </div>
      </div>

      <span className="shrink-0 rounded-xl border border-primary-300/25 bg-background-50 px-2.5 py-1.5 text-xs font-semibold text-text-900 transition group-hover:border-accent-500/60 group-hover:bg-accent-500 group-hover:text-[#f5f0f0] sm:px-3">
        Open
      </span>
    </button>
  )
}
