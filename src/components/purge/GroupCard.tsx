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
      className="group flex w-full items-center gap-4 rounded-2xl border border-primary-300/20 bg-background-100 p-4 text-left transition duration-150 hover:-translate-y-0.5 hover:border-primary-300/50 hover:bg-background-200/45 focus:outline-none focus:ring-2 focus:ring-accent-500/60"
    >
      <Avatar
        name={group.title}
        src={avatarUrl}
        thumbSrc={group.thumbDataUrl}
        size="md"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate font-heading text-lg leading-snug text-text-950 group-hover:text-primary-800">
            {group.title}
          </h3>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-text-700">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-100 px-2.5 py-0.5 font-medium text-text-900">
            {group.kind === 'forum' ? (
              <MessagesSquare className="size-3 text-accent-500" />
            ) : (
              <MessageSquare className="size-3 text-primary-600" />
            )}
            {KIND_LABELS[group.kind]}
          </span>

          {group.isArchived && (
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary-100 px-2.5 py-0.5 font-medium text-text-800">
              <Archive className="size-3" />
              Archived
            </span>
          )}

          {group.membersCount !== null && (
            <span className="inline-flex items-center gap-1 text-text-600">
              <Users className="size-3" />
              {formatCount(group.membersCount)}
            </span>
          )}

          {group.username && (
            <span className="truncate text-text-600">@{group.username}</span>
          )}
        </div>
      </div>

      <span className="shrink-0 rounded-xl border border-primary-300/25 bg-background-50 px-3 py-1.5 text-xs font-semibold text-text-900 transition group-hover:border-accent-500/60 group-hover:bg-accent-500 group-hover:text-[#f5f0f0]">
        Open
      </span>
    </button>
  )
}
