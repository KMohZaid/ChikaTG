import type { CachedDialog, DialogKind, EligibleGroup, GroupKind } from './types'

const CACHE_KEY_PREFIX = 'chikatg:groups:'
const DIALOG_CACHE_KEY_PREFIX = 'chikatg:dialogs:'
const SENT_COUNTS_KEY_PREFIX = 'chikatg:sentCounts:'
const TG_BACKUP_KEY_PREFIX = 'chikatg:groups:tg:'
const TG_DIALOG_BACKUP_KEY_PREFIX = 'chikatg:dialogs:tg:'
const VALID_KINDS = new Set<GroupKind>(['group', 'supergroup', 'forum'])
const VALID_DIALOG_KINDS = new Set<DialogKind>([
  'group',
  'supergroup',
  'forum',
  'channel',
  'user',
  'bot',
])

export interface CachedGroupList {
  updatedAt: number
  groups: EligibleGroup[]
}

export interface CachedDialogList {
  updatedAt: number
  dialogs: CachedDialog[]
}

function getCacheKey(accountId: string): string {
  return `${CACHE_KEY_PREFIX}${accountId}`
}

function getDialogCacheKey(accountId: string): string {
  return `${DIALOG_CACHE_KEY_PREFIX}${accountId}`
}

function getSentCountsKey(accountId: string): string {
  return `${SENT_COUNTS_KEY_PREFIX}${accountId}`
}

function getTelegramBackupKey(telegramId: number): string {
  return `${TG_BACKUP_KEY_PREFIX}${telegramId}`
}

function getTelegramDialogBackupKey(telegramId: number): string {
  return `${TG_DIALOG_BACKUP_KEY_PREFIX}${telegramId}`
}

function parseDialog(raw: unknown): CachedDialog | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (
    typeof obj.id !== 'number' ||
    typeof obj.title !== 'string' ||
    typeof obj.kind !== 'string' ||
    !VALID_DIALOG_KINDS.has(obj.kind as DialogKind)
  ) {
    return null
  }

  return {
    id: obj.id,
    title: obj.title,
    username: typeof obj.username === 'string' ? obj.username : null,
    kind: obj.kind as DialogKind,
    membersCount: typeof obj.membersCount === 'number' ? obj.membersCount : null,
    isArchived: Boolean(obj.isArchived),
    hasPhoto: Boolean(obj.hasPhoto),
    unreadCount: typeof obj.unreadCount === 'number' ? obj.unreadCount : 0,
    unreadMentionsCount:
      typeof obj.unreadMentionsCount === 'number' ? obj.unreadMentionsCount : 0,
    unreadReactionsCount:
      typeof obj.unreadReactionsCount === 'number' ? obj.unreadReactionsCount : 0,
    unreadPollVotesCount:
      typeof obj.unreadPollVotesCount === 'number' ? obj.unreadPollVotesCount : 0,
    isBanned: Boolean(obj.isBanned),
    isDeactivated: Boolean(obj.isDeactivated),
  }
}

function parseGroup(raw: unknown): EligibleGroup | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (
    typeof obj.id !== 'number' ||
    typeof obj.title !== 'string' ||
    typeof obj.kind !== 'string' ||
    !VALID_KINDS.has(obj.kind as GroupKind)
  ) {
    return null
  }

  return {
    id: obj.id,
    title: obj.title,
    username: typeof obj.username === 'string' ? obj.username : null,
    kind: obj.kind as GroupKind,
    membersCount: typeof obj.membersCount === 'number' ? obj.membersCount : null,
    isArchived: Boolean(obj.isArchived),
    thumbDataUrl: typeof obj.thumbDataUrl === 'string' ? obj.thumbDataUrl : null,
    hasPhoto: Boolean(obj.hasPhoto),
  }
}

export function loadCachedGroups(
  accountId: string,
  storage: Storage = window.localStorage,
): CachedGroupList | null {
  try {
    const raw = storage.getItem(getCacheKey(accountId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { updatedAt?: unknown; groups?: unknown }
    if (!Array.isArray(parsed.groups)) return null

    const groups: EligibleGroup[] = []
    for (const item of parsed.groups) {
      const g = parseGroup(item)
      if (g) groups.push(g)
    }
    return {
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      groups,
    }
  } catch {
    return null
  }
}

export function saveCachedGroups(
  accountId: string,
  groups: EligibleGroup[],
  storage: Storage = window.localStorage,
): number {
  const updatedAt = Date.now()
  try {
    storage.setItem(getCacheKey(accountId), JSON.stringify({ updatedAt, groups }))
  } catch {
    // Strip inline thumbs if localStorage quota is tight so group metadata still caches
    try {
      const compact = groups.map((g) => ({ ...g, thumbDataUrl: null }))
      storage.setItem(getCacheKey(accountId), JSON.stringify({ updatedAt, groups: compact }))
    } catch {
      // Ignore unrecoverable storage quota errors
    }
  }
  return updatedAt
}

export function upsertCachedGroups(
  accountId: string,
  incoming: EligibleGroup[],
  storage: Storage = window.localStorage,
): CachedGroupList {
  const existing = loadCachedGroups(accountId, storage)?.groups ?? []
  const byId = new Map<number, EligibleGroup>()
  for (const g of existing) {
    byId.set(g.id, g)
  }
  for (const g of incoming) {
    byId.set(g.id, g)
  }
  const merged = Array.from(byId.values())
  const updatedAt = saveCachedGroups(accountId, merged, storage)
  return { updatedAt, groups: merged }
}

export function loadCachedDialogs(
  accountId: string,
  storage: Storage = window.localStorage,
): CachedDialogList | null {
  try {
    const raw = storage.getItem(getDialogCacheKey(accountId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { updatedAt?: unknown; dialogs?: unknown }
    if (!Array.isArray(parsed.dialogs)) return null

    const dialogs: CachedDialog[] = []
    for (const item of parsed.dialogs) {
      const d = parseDialog(item)
      if (d) dialogs.push(d)
    }
    return {
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      dialogs,
    }
  } catch {
    return null
  }
}

export function saveCachedDialogs(
  accountId: string,
  dialogs: CachedDialog[],
  storage: Storage = window.localStorage,
): number {
  const updatedAt = Date.now()
  try {
    storage.setItem(getDialogCacheKey(accountId), JSON.stringify({ updatedAt, dialogs }))
  } catch {
    // Ignore unrecoverable storage quota errors
  }
  return updatedAt
}

export function updateCachedDialogUnreadCount(
  accountId: string,
  dialogId: number,
  metric: 'mentions' | 'messages' | 'reactions' | 'pollVotes',
  count: number,
  storage: Storage = window.localStorage,
): CachedDialog[] | null {
  const existing = loadCachedDialogs(accountId, storage)
  if (!existing) return null

  const safeCount = Math.max(0, count)
  const updated = existing.dialogs.map((d) => {
    if (d.id !== dialogId) return d
    switch (metric) {
      case 'mentions':
        return { ...d, unreadMentionsCount: safeCount }
      case 'reactions':
        return { ...d, unreadReactionsCount: safeCount }
      case 'pollVotes':
        return { ...d, unreadPollVotesCount: safeCount }
      case 'messages':
        return { ...d, unreadCount: safeCount }
    }
  })

  saveCachedDialogs(accountId, updated, storage)
  return updated
}

export function clearCachedDialogUnread(
  accountId: string,
  dialogId: number,
  metric: 'mentions' | 'messages' | 'reactions' | 'pollVotes',
  storage: Storage = window.localStorage,
): CachedDialog[] | null {
  return updateCachedDialogUnreadCount(accountId, dialogId, metric, 0, storage)
}

export function loadCachedSentCounts(
  accountId: string,
  storage: Storage = window.localStorage,
): Record<number, number> {
  try {
    const raw = storage.getItem(getSentCountsKey(accountId))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return {}
    const result: Record<number, number> = {}
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k)
      if (Number.isSafeInteger(id) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        result[id] = v
      }
    }
    return result
  } catch {
    return {}
  }
}

export function saveCachedSentCounts(
  accountId: string,
  counts: Record<number, number>,
  storage: Storage = window.localStorage,
): void {
  try {
    storage.setItem(getSentCountsKey(accountId), JSON.stringify(counts))
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCachedGroups(
  accountId: string,
  storage: Storage = window.localStorage,
): void {
  try {
    storage.removeItem(getCacheKey(accountId))
    storage.removeItem(getDialogCacheKey(accountId))
    storage.removeItem(getSentCountsKey(accountId))
  } catch {
    // Ignore storage errors
  }
}

export function clearTelegramGroupBackup(
  telegramId: number,
  storage: Storage = window.localStorage,
): void {
  try {
    storage.removeItem(getTelegramBackupKey(telegramId))
    storage.removeItem(getTelegramDialogBackupKey(telegramId))
  } catch {
    // Ignore storage errors
  }
}

/** Preserves an expiring Account's cached groups & dialogs keyed by Telegram user ID before wiping its auth session. */
export function preserveGroupsForTelegramUser(
  accountId: string,
  telegramId: number,
  storage: Storage = window.localStorage,
): void {
  const cachedDialogs = loadCachedDialogs(accountId, storage)
  if (cachedDialogs && cachedDialogs.dialogs.length > 0) {
    try {
      storage.setItem(
        getTelegramDialogBackupKey(telegramId),
        JSON.stringify({ updatedAt: cachedDialogs.updatedAt, dialogs: cachedDialogs.dialogs }),
      )
    } catch {
      // Ignore storage quota errors
    }
  }

  const cached = loadCachedGroups(accountId, storage)
  if (!cached || cached.groups.length === 0) return

  try {
    storage.setItem(
      getTelegramBackupKey(telegramId),
      JSON.stringify({ updatedAt: cached.updatedAt, groups: cached.groups }),
    )
  } catch {
    try {
      const compact = cached.groups.map((g) => ({ ...g, thumbDataUrl: null }))
      storage.setItem(
        getTelegramBackupKey(telegramId),
        JSON.stringify({ updatedAt: cached.updatedAt, groups: compact }),
      )
    } catch {
      // Ignore storage quota errors
    }
  }
}

/** Restores cached groups & dialogs from duplicate Accounts or an expired-session backup into the new Account ID. */
export function restoreGroupsForTelegramUser(
  targetAccountId: string,
  telegramId: number,
  sourceAccountIds: string[] = [],
  storage: Storage = window.localStorage,
): CachedGroupList | null {
  const dialogMap = new Map<number, CachedDialog>()
  for (const sourceId of sourceAccountIds) {
    if (sourceId === targetAccountId) continue
    const existingDialogs = loadCachedDialogs(sourceId, storage)
    for (const d of existingDialogs?.dialogs ?? []) {
      dialogMap.set(d.id, d)
    }
  }
  try {
    const rawDialogBackup = storage.getItem(getTelegramDialogBackupKey(telegramId))
    if (rawDialogBackup) {
      const parsed = JSON.parse(rawDialogBackup) as { dialogs?: unknown }
      if (Array.isArray(parsed.dialogs)) {
        for (const item of parsed.dialogs) {
          const d = parseDialog(item)
          if (d) dialogMap.set(d.id, d)
        }
      }
      storage.removeItem(getTelegramDialogBackupKey(telegramId))
    }
  } catch {
    // Ignore malformed dialog backup
  }
  if (dialogMap.size > 0) {
    const existingTarget = loadCachedDialogs(targetAccountId, storage)?.dialogs ?? []
    for (const d of existingTarget) dialogMap.set(d.id, d)
    saveCachedDialogs(targetAccountId, Array.from(dialogMap.values()), storage)
  }

  const collected: EligibleGroup[] = []

  for (const sourceId of sourceAccountIds) {
    if (sourceId === targetAccountId) continue
    const existing = loadCachedGroups(sourceId, storage)
    if (existing?.groups.length) {
      collected.push(...existing.groups)
    }
  }

  try {
    const rawBackup = storage.getItem(getTelegramBackupKey(telegramId))
    if (rawBackup) {
      const parsed = JSON.parse(rawBackup) as { groups?: unknown }
      if (Array.isArray(parsed.groups)) {
        for (const item of parsed.groups) {
          const g = parseGroup(item)
          if (g) collected.push(g)
        }
      }
      storage.removeItem(getTelegramBackupKey(telegramId))
    }
  } catch {
    // Ignore malformed backup
  }

  if (collected.length === 0) {
    return loadCachedGroups(targetAccountId, storage)
  }

  return upsertCachedGroups(targetAccountId, collected, storage)
}
