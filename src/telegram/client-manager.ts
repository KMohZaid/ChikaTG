import {
  IdbStorage,
  TelegramClient,
  networkMiddlewares,
  type FileDownloadLocation,
} from '@mtcute/web'
import {
  resolveClientCredentials,
  type CredentialPresetId,
  type CustomApiConfig,
} from '../lib/api-presets'
import { isUnauthorizedSessionError } from '../lib/utils'
import { deleteAccountStorage, getAccountDbName } from './account-store'
import { clearCachedGroups } from './group-cache'
import type { ConnectedAccount } from './types'

const activeClients = new Map<string, TelegramClient>()
const pendingConnections = new Map<string, Promise<TelegramClient>>()
const avatarUrlCache = new Map<string, string>()

export function createAccountId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function createTelegramClient(
  accountId: string,
  presetId: CredentialPresetId,
  customApi?: CustomApiConfig,
  onUnauthorized?: (accountId: string) => void,
): TelegramClient {
  const creds = resolveClientCredentials(presetId, customApi)

  const client = new TelegramClient({
    apiId: creds.apiId,
    apiHash: creds.apiHash,
    storage: new IdbStorage(getAccountDbName(accountId)),
    disableUpdates: true,
    logLevel: import.meta.env.DEV ? 3 : 1,
    initConnectionOptions: creds.initConnectionOptions,
    network: {
      middlewares: networkMiddlewares.basic({
        floodWaiter: {
          maxWait: 0,
        },
      }),
    },
  })

  if (onUnauthorized) {
    client.onError.add((err) => {
      if (isUnauthorizedSessionError(err)) {
        onUnauthorized(accountId)
      }
    })
  }

  return client
}

export function registerLiveClient(accountId: string, client: TelegramClient): void {
  activeClients.set(accountId, client)
}

export async function getOrConnectClient(
  account: ConnectedAccount,
  onUnauthorized?: (accountId: string) => void,
): Promise<TelegramClient> {
  const existing = activeClients.get(account.id)
  if (existing) return existing

  const pending = pendingConnections.get(account.id)
  if (pending) return pending

  const promise = (async () => {
    const client = createTelegramClient(
      account.id,
      account.presetId,
      account.customApi,
      onUnauthorized,
    )
    try {
      await client.connect()
      activeClients.set(account.id, client)
      return client
    } catch (err) {
      await client.destroy().catch(() => {})
      throw err
    } finally {
      pendingConnections.delete(account.id)
    }
  })()

  pendingConnections.set(account.id, promise)
  return promise
}

export async function disposeClient(accountId: string, wipeStorage = false): Promise<void> {
  const client = activeClients.get(accountId)
  activeClients.delete(accountId)
  pendingConnections.delete(accountId)

  if (client) {
    await client.destroy().catch(() => {})
  }

  // Revoke cached object URLs scoped to this account
  for (const [key, url] of avatarUrlCache.entries()) {
    if (key.startsWith(`${accountId}:`)) {
      URL.revokeObjectURL(url)
      avatarUrlCache.delete(key)
    }
  }

  if (wipeStorage) {
    clearCachedGroups(accountId)
    await deleteAccountStorage(accountId)
  }
}

export async function signOutAndRemoveClient(account: ConnectedAccount): Promise<void> {
  let client = activeClients.get(account.id)
  if (!client) {
    try {
      client = createTelegramClient(account.id, account.presetId, account.customApi)
      await client.connect()
    } catch {
      client = undefined
    }
  }

  if (client) {
    await client.logOut().catch(() => {})
  }

  await disposeClient(account.id, true)
}

export async function loadAvatarObjectUrl(
  accountId: string,
  cacheKey: string,
  client: TelegramClient,
  location: FileDownloadLocation,
): Promise<string | null> {
  const fullKey = `${accountId}:${cacheKey}`
  const cached = avatarUrlCache.get(fullKey)
  if (cached) return cached

  try {
    const buffer = await client.downloadAsBuffer(location)
    const copy = new Uint8Array(buffer.byteLength)
    copy.set(buffer)
    const blob = new Blob([copy], { type: 'image/jpeg' })
    const objectUrl = URL.createObjectURL(blob)
    avatarUrlCache.set(fullKey, objectUrl)
    return objectUrl
  } catch {
    return null
  }
}
