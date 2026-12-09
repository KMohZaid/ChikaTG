import type { CredentialPresetId, CustomApiConfig } from '../lib/api-presets'

export interface ConnectedAccount {
  id: string
  telegramId: number
  name: string
  username: string | null
  phoneNumber: string | null
  presetId: CredentialPresetId
  customApi?: CustomApiConfig
  dcId: number
  addedAt: number
}

export type GroupKind = 'group' | 'supergroup' | 'forum'

export type DialogKind = GroupKind | 'channel' | 'user' | 'bot'

export interface EligibleGroup {
  id: number
  title: string
  username: string | null
  kind: GroupKind
  membersCount: number | null
  isArchived: boolean
  thumbDataUrl: string | null
  hasPhoto: boolean
}

export interface CachedDialog {
  id: number
  title: string
  username: string | null
  kind: DialogKind
  membersCount: number | null
  isArchived: boolean
  hasPhoto: boolean
  unreadCount: number
  unreadMentionsCount: number
  unreadReactionsCount: number
  unreadPollVotesCount: number
  isBanned?: boolean
  isDeactivated?: boolean
}

export type PurgePhase =
  | 'idle'
  | 'counting'
  | 'confirming'
  | 'deleting'
  | 'flood_wait'
  | 'verifying'
  | 'completed'
  | 'completed_with_remaining'
  | 'stopped'
  | 'error'

export interface PurgeSnapshot {
  phase: PurgePhase
  pass: number
  maxPasses: number
  totalEstimated: number
  deletedCount: number
  remainingCount: number | null
  floodWaitSeconds: number
  undeletableCount: number
  errorMessage: string | null
}
