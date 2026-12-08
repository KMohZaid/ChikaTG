import type { EligibleGroup, GroupKind } from './types'

const CACHE_KEY_PREFIX = 'chikatg:groups:'
const TG_BACKUP_KEY_PREFIX = 'chikatg:groups:tg:'
const VALID_KINDS = new Set<GroupKind>(['group', 'supergroup', 'forum'])

export interface CachedGroupList {
  updatedAt: number
  groups: EligibleGroup[]
}

function getCacheKey(accountId: string): string {
  return `${CACHE_KEY_PREFIX}${accountId}`
}

function getTelegramBackupKey(telegramId: number): string {
  return `${TG_BACKUP_KEY_PREFIX}${telegramId}`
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

export function clearCachedGroups(
  accountId: string,
  storage: Storage = window.localStorage,
): void {
  try {
    storage.removeItem(getCacheKey(accountId))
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
  } catch {
    // Ignore storage errors
  }
}

/** Preserves an expiring Account's cached groups keyed by Telegram user ID before wiping its auth session. */
export function preserveGroupsForTelegramUser(
  accountId: string,
  telegramId: number,
  storage: Storage = window.localStorage,
): void {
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

/** Restores cached groups from duplicate Accounts or an expired-session backup into the new Account ID. */
export function restoreGroupsForTelegramUser(
  targetAccountId: string,
  telegramId: number,
  sourceAccountIds: string[] = [],
  storage: Storage = window.localStorage,
): CachedGroupList | null {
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
