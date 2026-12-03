import type { CredentialPresetId, CustomApiConfig } from '../lib/api-presets'
import type { ConnectedAccount } from './types'

const ACCOUNTS_KEY = 'chikatg:accounts'
const ACTIVE_ACCOUNT_KEY = 'chikatg:activeAccountId'

const VALID_PRESETS = new Set<CredentialPresetId>([
  'chikatg-default',
  'telegram-web',
  'telegram-desktop',
  'custom',
])

function isValidCustomApi(raw: unknown): raw is CustomApiConfig {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return typeof obj.apiId === 'string' && typeof obj.apiHash === 'string'
}

function parseAccount(raw: unknown): ConnectedAccount | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  if (
    typeof obj.id !== 'string' ||
    typeof obj.telegramId !== 'number' ||
    typeof obj.name !== 'string' ||
    typeof obj.presetId !== 'string' ||
    !VALID_PRESETS.has(obj.presetId as CredentialPresetId)
  ) {
    return null
  }

  return {
    id: obj.id,
    telegramId: obj.telegramId,
    name: obj.name,
    username: typeof obj.username === 'string' ? obj.username : null,
    phoneNumber: typeof obj.phoneNumber === 'string' ? obj.phoneNumber : null,
    presetId: obj.presetId as CredentialPresetId,
    customApi: isValidCustomApi(obj.customApi) ? obj.customApi : undefined,
    dcId: typeof obj.dcId === 'number' ? obj.dcId : 2,
    addedAt: typeof obj.addedAt === 'number' ? obj.addedAt : Date.now(),
  }
}

export function loadAccounts(storage: Storage = window.localStorage): ConnectedAccount[] {
  try {
    const raw = storage.getItem(ACCOUNTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    const accounts: ConnectedAccount[] = []
    for (const item of parsed) {
      const account = parseAccount(item)
      if (account) accounts.push(account)
    }
    return accounts
  } catch {
    return []
  }
}

export function saveAccounts(
  accounts: ConnectedAccount[],
  storage: Storage = window.localStorage,
): void {
  storage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
}

export function loadActiveAccountId(storage: Storage = window.localStorage): string | null {
  try {
    const val = storage.getItem(ACTIVE_ACCOUNT_KEY)
    return val && val.trim() ? val : null
  } catch {
    return null
  }
}

export function saveActiveAccountId(
  accountId: string | null,
  storage: Storage = window.localStorage,
): void {
  if (!accountId) {
    storage.removeItem(ACTIVE_ACCOUNT_KEY)
  } else {
    storage.setItem(ACTIVE_ACCOUNT_KEY, accountId)
  }
}

export function getAccountDbName(accountId: string): string {
  return `chikatg:${accountId}`
}

export async function deleteAccountStorage(accountId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const dbName = getAccountDbName(accountId)

  await new Promise<void>((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(dbName)
      request.onsuccess = () => resolve()
      request.onerror = () => resolve()
      request.onblocked = () => resolve()
    } catch {
      resolve()
    }
  })
}
