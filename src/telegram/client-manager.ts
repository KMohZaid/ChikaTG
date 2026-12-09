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
const AVATAR_CACHE_NAME = 'chikatg-avatars-v1'

function getAvatarCacheRequestUrl(accountId: string, cacheKey: string): string {
  return `https://chikatg.local/avatars/${encodeURIComponent(accountId)}/${encodeURIComponent(cacheKey)}`
}

async function readPersistentAvatarBlob(
  accountId: string,
  cacheKey: string,
): Promise<Blob | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(AVATAR_CACHE_NAME)
    const match = await cache.match(getAvatarCacheRequestUrl(accountId, cacheKey))
    if (!match) return null
    return await match.blob()
  } catch {
    return null
  }
}

async function writePersistentAvatarBlob(
  accountId: string,
  cacheKey: string,
  blob: Blob,
): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(AVATAR_CACHE_NAME)
    await cache.put(
      getAvatarCacheRequestUrl(accountId, cacheKey),
      new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }),
    )
  } catch {
    // Ignore CacheStorage quota or privacy-mode errors
  }
}

async function clearPersistentAvatars(accountId: string): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const prefix = `https://chikatg.local/avatars/${encodeURIComponent(accountId)}/`
    const cache = await caches.open(AVATAR_CACHE_NAME)
    const keys = await cache.keys()
    await Promise.all(
      keys.filter((req) => req.url.startsWith(prefix)).map((req) => cache.delete(req)),
    )
  } catch {
    // Ignore CacheStorage errors
  }
}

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
    await clearPersistentAvatars(accountId)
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

export async function readCachedAvatarUrl(
  accountId: string,
  cacheKey: string,
): Promise<string | null> {
  const fullKey = `${accountId}:${cacheKey}`
  const memCached = avatarUrlCache.get(fullKey)
  if (memCached) return memCached

  const blob = await readPersistentAvatarBlob(accountId, cacheKey)
  if (!blob) return null

  const objectUrl = URL.createObjectURL(blob)
  avatarUrlCache.set(fullKey, objectUrl)
  return objectUrl
}

export async function getCachedAvatarUrls(
  accountId: string,
  cacheKeys: string[],
): Promise<Record<string, string>> {
  const entries = await Promise.all(
    cacheKeys.map(async (key) => [key, await readCachedAvatarUrl(accountId, key)] as const),
  )
  const result: Record<string, string> = {}
  for (const [key, url] of entries) {
    if (url) result[key] = url
  }
  return result
}

export async function loadAvatarObjectUrl(
  accountId: string,
  cacheKey: string,
  client: TelegramClient,
  location: FileDownloadLocation,
): Promise<string | null> {
  const existing = await readCachedAvatarUrl(accountId, cacheKey)
  if (existing) return existing

  const fullKey = `${accountId}:${cacheKey}`
  try {
    const buffer = await client.downloadAsBuffer(location)
    const copy = new Uint8Array(buffer.byteLength)
    copy.set(buffer)
    const blob = new Blob([copy], { type: 'image/jpeg' })
    void writePersistentAvatarBlob(accountId, cacheKey, blob)
    const objectUrl = URL.createObjectURL(blob)
    avatarUrlCache.set(fullKey, objectUrl)
    return objectUrl
  } catch {
    return null
  }
}
