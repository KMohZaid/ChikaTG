import {
  Chat,
  Dialog,
  getMarkedPeerId,
  Long,
  type Peer,
  type TelegramClient,
  type tl,
} from '@mtcute/web'
import { uint8ToBase64 } from '../lib/utils'
import { loadAvatarObjectUrl } from './client-manager'
import { sleepWithSignal, withFloodWaitRetry } from './flood-wait'
import type { CachedDialog, DialogKind, EligibleGroup, GroupKind } from './types'

export type ParsedGroupLookup =
  | { kind: 'id'; rawBareId: string; candidateIds: number[] }
  | { kind: 'username'; username: string }
  | { kind: 'invite'; link: string }

function getThumbDataUrl(chat: Chat): string | null {
  try {
    const thumb = chat.photo?.thumb
    if (!thumb || thumb.length === 0) return null
    return `data:image/jpeg;base64,${uint8ToBase64(thumb)}`
  } catch {
    return null
  }
}

export function classifyEligibleGroup(peer: Peer, isArchived: boolean): EligibleGroup | null {
  if (peer.type !== 'chat') return null
  if (peer.isBanned) return null

  if (peer.raw._ === 'chat' && peer.raw.deactivated) return null
  if (peer.chatType !== 'group' && peer.chatType !== 'supergroup') return null

  const kind: GroupKind = peer.isForum
    ? 'forum'
    : peer.chatType === 'supergroup'
      ? 'supergroup'
      : 'group'

  return {
    id: peer.id,
    title: peer.title || 'Untitled group',
    username: peer.username,
    kind,
    membersCount: peer.membersCount,
    isArchived,
    thumbDataUrl: getThumbDataUrl(peer),
    hasPhoto: Boolean(peer.photo),
  }
}

export function classifyDialog(dialog: Dialog, isArchived: boolean): CachedDialog {
  const peer = dialog.peer
  let kind: DialogKind = 'group'
  let title = 'Untitled chat'
  let username: string | null = null
  let membersCount: number | null = null
  let hasPhoto = false
  let isBanned = false
  let isDeactivated = false

  if (peer.type === 'user') {
    kind = peer.isBot ? 'bot' : 'user'
    title = peer.displayName || peer.username || 'Telegram User'
    username = peer.username
    hasPhoto = Boolean(peer.photo)
  } else {
    kind =
      peer.chatType === 'channel'
        ? 'channel'
        : peer.isForum
          ? 'forum'
          : peer.chatType === 'supergroup'
            ? 'supergroup'
            : 'group'
    title = peer.title || 'Untitled chat'
    username = peer.username
    membersCount = peer.membersCount
    hasPhoto = Boolean(peer.photo)
    isBanned = Boolean(peer.isBanned)
    isDeactivated = peer.raw._ === 'chat' && Boolean(peer.raw.deactivated)
  }

  return {
    id: peer.id,
    title,
    username,
    kind,
    membersCount,
    isArchived,
    hasPhoto,
    unreadCount: dialog.unreadCount,
    unreadMentionsCount: dialog.unreadMentionsCount,
    unreadReactionsCount: dialog.unreadReactionsCount,
    unreadPollVotesCount: dialog.unreadPollVotesCount,
    isBanned,
    isDeactivated,
  }
}

export function buildTelegramChatLink(
  dialog: Pick<CachedDialog, 'id' | 'username'>,
): { url: string; isPrivate: boolean } {
  if (dialog.username) {
    return {
      url: `https://t.me/${dialog.username}`,
      isPrivate: false,
    }
  }
  const bareId = String(dialog.id).replace(/^-100/, '').replace(/^-/, '')
  return {
    url: `https://t.me/c/${bareId}/1`,
    isPrivate: true,
  }
}

function uniqueNumbers(nums: number[]): number[] {
  const seen = new Set<number>()
  const out: number[] = []
  for (const n of nums) {
    if (Number.isSafeInteger(n) && n !== 0 && !seen.has(n)) {
      seen.add(n)
      out.push(n)
    }
  }
  return out
}

export function parseGroupLookupInput(raw: string): ParsedGroupLookup | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Private chat message links: https://t.me/c/1234/345 (or /c/1234/topic/345)
  const privateLink = trimmed.match(
    /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/c\/(\d+)(?:\/\d+)*\/?(?:\?.*)?$/i,
  )
  if (privateLink) {
    const bare = privateLink[1]
    return {
      kind: 'id',
      rawBareId: bare,
      candidateIds: uniqueNumbers([
        Number(`-100${bare}`),
        -Number(bare),
        Number(bare),
      ]),
    }
  }

  // Invite links: https://t.me/+xxxx or https://t.me/joinchat/xxxx
  const inviteLink = trimmed.match(
    /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:\+|joinchat\/)[A-Za-z0-9_-]+\/?(?:\?.*)?$/i,
  )
  if (inviteLink) {
    return {
      kind: 'invite',
      link: trimmed.startsWith('http') ? trimmed : `https://${trimmed}`,
    }
  }

  // Public group links / message links: https://t.me/username or https://t.me/username/345
  const publicLink = trimmed.match(
    /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/([A-Za-z][A-Za-z0-9_]{2,})(?:\/\d+)*\/?(?:\?.*)?$/i,
  )
  if (publicLink) {
    return {
      kind: 'username',
      username: publicLink[1],
    }
  }

  // Numeric group ID: -1001234, -1234, or 1234
  if (/^-?\d+$/.test(trimmed)) {
    if (trimmed.startsWith('-100') && trimmed.length > 4) {
      const bare = trimmed.slice(4)
      return {
        kind: 'id',
        rawBareId: bare,
        candidateIds: uniqueNumbers([Number(trimmed), -Number(bare), Number(bare)]),
      }
    }
    if (trimmed.startsWith('-')) {
      const bare = trimmed.slice(1)
      return {
        kind: 'id',
        rawBareId: bare,
        candidateIds: uniqueNumbers([Number(trimmed), Number(`-100${bare}`), Number(bare)]),
      }
    }
    return {
      kind: 'id',
      rawBareId: trimmed,
      candidateIds: uniqueNumbers([
        Number(`-100${trimmed}`),
        -Number(trimmed),
        Number(trimmed),
      ]),
    }
  }

  // Bare username: @mygroup or mygroup
  const usernameMatch = trimmed.match(/^@?([A-Za-z][A-Za-z0-9_]{2,})$/)
  if (usernameMatch) {
    return {
      kind: 'username',
      username: usernameMatch[1],
    }
  }

  return null
}

export function matchesGroupSearch(
  group: Pick<EligibleGroup, 'id' | 'title' | 'username'>,
  rawQuery: string,
): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true

  const cleanUsernameQuery = q.startsWith('@') ? q.slice(1) : q
  if (group.title.toLowerCase().includes(q)) return true
  if (group.username && group.username.toLowerCase().includes(cleanUsernameQuery)) return true

  // Support searching by full marked ID (-100123456), ID without -100 (123456), or partial/half ID
  if (/^-?\d+$/.test(q)) {
    const full = String(group.id)
    const abs = full.replace(/^-/, '')
    const bare = full.startsWith('-100') ? full.slice(4) : abs
    const qBare = q.startsWith('-100') ? q.slice(4) : q.replace(/^-/, '')
    if (qBare.length > 0 && (full.includes(q) || abs.includes(qBare) || bare.includes(qBare))) {
      return true
    }
  }

  return false
}

export interface DialogScanStats {
  phase: 'active' | 'archived'
  scannedInPhase: number
  totalInPhase: number | null
  scannedTotal: number
  totalKnownDialogs: number | null
  groupsCount: number
  ignoredChannels: number
  ignoredUsers: number
  ignoredBots: number
  ignoredOther: number
}

function extractDialogsTotalCount(raw: tl.messages.TypeDialogs): number | null {
  if (raw._ === 'messages.dialogsSlice') return raw.count
  if (raw._ === 'messages.dialogs') return raw.dialogs.length
  return null
}

/** mtcute equivalent of Pyrogram/Kurigram get_dialogs_count across active and archived folders. */
export async function fetchDialogsCount(
  client: TelegramClient,
  options: {
    signal?: AbortSignal
    onFloodWait?: (seconds: number) => void
    sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  } = {},
): Promise<{ activeCount: number; archivedCount: number; totalCount: number }> {
  const { signal, onFloodWait, sleep = sleepWithSignal } = options
  const counts: Record<0 | 1, number> = { 0: 0, 1: 0 }

  for (const folderId of [0, 1] as const) {
    if (signal?.aborted) break
    const raw = await withFloodWaitRetry(
      () =>
        client.call({
          _: 'messages.getDialogs',
          folderId,
          offsetDate: 0,
          offsetId: 0,
          offsetPeer: { _: 'inputPeerEmpty' },
          limit: 1,
          hash: Long.ZERO,
        }),
      { signal, onFloodWait, sleep },
    )
    counts[folderId] = extractDialogsTotalCount(raw) ?? 0
  }

  return {
    activeCount: counts[0],
    archivedCount: counts[1],
    totalCount: counts[0] + counts[1],
  }
}

export async function fetchAllGroupsResumable(
  client: TelegramClient,
  options: {
    signal?: AbortSignal
    pageDelayMs?: number
    onProgress?: (
      groups: EligibleGroup[],
      phase: 'active' | 'archived',
      stats: DialogScanStats,
      dialogs: CachedDialog[],
    ) => void
    onFloodWait?: (seconds: number) => void
    sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  } = {},
): Promise<{
  groups: EligibleGroup[]
  dialogs: CachedDialog[]
  chatById: Map<number, Chat>
  stats: DialogScanStats
}> {
  const {
    signal,
    pageDelayMs = 250,
    onProgress,
    onFloodWait,
    sleep = sleepWithSignal,
  } = options

  const byId = new Map<number, EligibleGroup>()
  const dialogsById = new Map<number, CachedDialog>()
  const chatById = new Map<number, Chat>()
  const seenDialogIds = new Set<number>()
  const folderTotals: { active: number | null; archived: number | null } = {
    active: null,
    archived: null,
  }
  let ignoredChannels = 0
  let ignoredUsers = 0
  let ignoredBots = 0
  let ignoredOther = 0

  let lastStats: DialogScanStats = {
    phase: 'active',
    scannedInPhase: 0,
    totalInPhase: null,
    scannedTotal: 0,
    totalKnownDialogs: null,
    groupsCount: 0,
    ignoredChannels: 0,
    ignoredUsers: 0,
    ignoredBots: 0,
    ignoredOther: 0,
  }

  for (const folderId of [0, 1] as const) {
    const phase = folderId === 0 ? 'active' : 'archived'
    const phaseSeenIds = new Set<number>()
    let offsetDate = 0
    let offsetId = 0
    let offsetPeer: tl.TypeInputPeer = { _: 'inputPeerEmpty' }
    let prevCursor = ''

    while (true) {
      if (signal?.aborted) break

      const raw = await withFloodWaitRetry(
        () =>
          client.call({
            _: 'messages.getDialogs',
            folderId,
            offsetDate,
            offsetId,
            offsetPeer,
            limit: 100,
            hash: Long.ZERO,
          }),
        { signal, onFloodWait, sleep },
      )

      if (folderTotals[phase] === null) {
        folderTotals[phase] = extractDialogsTotalCount(raw)
      }

      const dialogs = Dialog.parseTlDialogs(raw)
      if (dialogs.length === 0) break

      for (const dialog of dialogs) {
        const peer = dialog.peer
        phaseSeenIds.add(peer.id)

        const archived = folderId === 1 || dialog.isArchived
        const classifiedDialog = classifyDialog(dialog, archived)
        const prevDialog = dialogsById.get(classifiedDialog.id)
        dialogsById.set(classifiedDialog.id, {
          ...classifiedDialog,
          isArchived: prevDialog ? prevDialog.isArchived || archived : archived,
        })

        const group = classifyEligibleGroup(peer, archived)
        if (group) {
          seenDialogIds.add(peer.id)
          const existing = byId.get(group.id)
          byId.set(group.id, {
            ...group,
            isArchived: existing ? existing.isArchived || archived : archived,
          })
          chatById.set(group.id, peer as Chat)
        } else if (!seenDialogIds.has(peer.id)) {
          seenDialogIds.add(peer.id)
          if (peer.type === 'user') {
            if (peer.isBot) ignoredBots++
            else ignoredUsers++
          } else if (peer.type === 'chat' && peer.chatType === 'channel') {
            ignoredChannels++
          } else {
            ignoredOther++
          }
        }
      }

      const phaseTotal = folderTotals[phase]
      const knownTotal =
        folderTotals.active !== null || folderTotals.archived !== null
          ? Math.max((folderTotals.active ?? 0) + (folderTotals.archived ?? 0), seenDialogIds.size)
          : null

      lastStats = {
        phase,
        scannedInPhase: phaseSeenIds.size,
        totalInPhase: phaseTotal !== null ? Math.max(phaseTotal, phaseSeenIds.size) : null,
        scannedTotal: seenDialogIds.size,
        totalKnownDialogs: knownTotal,
        groupsCount: byId.size,
        ignoredChannels,
        ignoredUsers,
        ignoredBots,
        ignoredOther,
      }

      onProgress?.(
        Array.from(byId.values()),
        phase,
        lastStats,
        Array.from(dialogsById.values()),
      )

      const last = dialogs[dialogs.length - 1]
      offsetPeer = last.peer.inputPeer
      offsetId = last.raw.topMessage
      if (last.lastMessage) {
        offsetDate = last.lastMessage.raw.date
      }

      const nextCursor = `${offsetId}:${offsetDate}:${getMarkedPeerId(offsetPeer)}`
      if (nextCursor === prevCursor) break
      prevCursor = nextCursor

      if (pageDelayMs > 0) {
        await sleep(pageDelayMs, signal)
      }
    }
  }

  return {
    groups: Array.from(byId.values()),
    dialogs: Array.from(dialogsById.values()),
    chatById,
    stats: lastStats,
  }
}

export async function refreshDialogsUnreadCounts(
  client: TelegramClient,
  dialogIds: number[],
  options: {
    signal?: AbortSignal
    batchSize?: number
    pageDelayMs?: number
    onProgress?: (updated: CachedDialog[], processed: number, total: number) => void
    onFloodWait?: (seconds: number) => void
    sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  } = {},
): Promise<CachedDialog[]> {
  const {
    signal,
    batchSize = 50,
    pageDelayMs = 200,
    onProgress,
    onFloodWait,
    sleep = sleepWithSignal,
  } = options

  const uniqueIds = Array.from(new Set(dialogIds))
  const total = uniqueIds.length
  const updated: CachedDialog[] = []
  let processed = 0

  for (let i = 0; i < uniqueIds.length; i += batchSize) {
    if (signal?.aborted) break
    const chunkIds = uniqueIds.slice(i, i + batchSize)
    const inputPeers: tl.TypeInputDialogPeer[] = []

    for (const id of chunkIds) {
      if (signal?.aborted) break
      try {
        const peer = await client.resolvePeer(id)
        inputPeers.push({ _: 'inputDialogPeer', peer })
      } catch {
        // Skip peer if accessHash is unavailable locally
      }
    }

    if (inputPeers.length > 0 && !signal?.aborted) {
      const res = await withFloodWaitRetry(
        () =>
          client.call({
            _: 'messages.getPeerDialogs',
            peers: inputPeers,
          }),
        { signal, onFloodWait, sleep },
      )

      const parsed = Dialog.parseTlDialogs(res)
      for (const dialog of parsed) {
        updated.push(classifyDialog(dialog, dialog.isArchived))
      }
    }

    processed = Math.min(total, i + chunkIds.length)
    onProgress?.([...updated], processed, total)

    if (pageDelayMs > 0 && processed < total && !signal?.aborted) {
      await sleep(pageDelayMs, signal)
    }
  }

  return updated
}

export async function lookupGroupByInput(
  client: TelegramClient,
  rawInput: string,
  options: {
    cachedGroups?: EligibleGroup[]
    signal?: AbortSignal
    onFloodWait?: (seconds: number) => void
  } = {},
): Promise<{ group: EligibleGroup; chat?: Chat }> {
  const parsed = parseGroupLookupInput(rawInput)
  if (!parsed) {
    throw new Error(
      'Enter a @username, group ID (like -100123456 or 123456), or message link (like https://t.me/c/1234/345).',
    )
  }

  const cachedById = new Map<number, EligibleGroup>(
    (options.cachedGroups ?? []).map((g) => [g.id, g]),
  )

  if (parsed.kind === 'id') {
    let nonGroupHit = false

    for (const candidateId of parsed.candidateIds) {
      try {
        const chat = await withFloodWaitRetry(() => client.getChat(candidateId), {
          signal: options.signal,
          onFloodWait: options.onFloodWait,
        })
        const isArchived = cachedById.get(chat.id)?.isArchived ?? false
        const classified = classifyEligibleGroup(chat, isArchived)
        if (classified) {
          return { group: classified, chat }
        }
        if (chat.chatType === 'channel') {
          nonGroupHit = true
        }
      } catch (err) {
        if (options.signal?.aborted) throw err
        // Check cached fallback for this ID if server lacks cached accessHash
        const cached = cachedById.get(candidateId)
        if (cached) {
          return { group: cached }
        }
      }
    }

    if (nonGroupHit) {
      throw new Error('That ID belongs to a broadcast channel, not a group.')
    }

    throw new Error(
      "Couldn't open that group directly by ID yet. Click 'Load & cache my groups' below once so Telegram shares its access key with your browser, then try again.",
    )
  }

  const target = parsed.kind === 'username' ? parsed.username : parsed.link
  const chat = await withFloodWaitRetry(() => client.getChat(target), {
    signal: options.signal,
    onFloodWait: options.onFloodWait,
  })
  const isArchived = cachedById.get(chat.id)?.isArchived ?? false
  const classified = classifyEligibleGroup(chat, isArchived)
  if (!classified) {
    throw new Error('That link or username points to a channel or user, not a group.')
  }

  return { group: classified, chat }
}

export async function searchGroupsOnTelegram(
  client: TelegramClient,
  rawQuery: string,
  options: {
    cachedGroups: EligibleGroup[]
    signal?: AbortSignal
    onFloodWait?: (seconds: number) => void
  },
): Promise<{ groups: EligibleGroup[]; chatById: Map<number, Chat> }> {
  const { cachedGroups, signal, onFloodWait } = options
  const cachedById = new Map<number, EligibleGroup>(cachedGroups.map((g) => [g.id, g]))
  const results = new Map<number, EligibleGroup>()
  const chatById = new Map<number, Chat>()

  const trimmed = rawQuery.trim()
  if (!trimmed) {
    return { groups: cachedGroups, chatById }
  }

  // 1. Try direct exact lookup if query looks like a username, ID, or t.me link
  if (parseGroupLookupInput(trimmed)) {
    try {
      const found = await lookupGroupByInput(client, trimmed, {
        cachedGroups,
        signal,
        onFloodWait,
      })
      results.set(found.group.id, found.group)
      if (found.chat) {
        chatById.set(found.group.id, found.chat)
      }
    } catch (err) {
      if (signal?.aborted) throw err
    }
  }

  // 2. Query Telegram's contacts.search when >= 3 characters (for names/usernames)
  const cleanSearch = trimmed.replace(/^@/, '')
  if (cleanSearch.length >= 3 && !/^-?\d+$/.test(cleanSearch)) {
    try {
      const found = await withFloodWaitRetry(
        () =>
          client.call({
            _: 'contacts.search',
            q: cleanSearch,
            limit: 50,
          }),
        { signal, onFloodWait },
      )

      const myPeerIds = new Set(found.myResults.map((p) => getMarkedPeerId(p)))
      for (const rawChat of found.chats) {
        const chat = new Chat(rawChat)
        const archived = cachedById.get(chat.id)?.isArchived ?? false
        const group = classifyEligibleGroup(chat, archived)
        if (!group) continue
        if (!myPeerIds.has(chat.id) && !chat.isMember) continue

        results.set(group.id, group)
        chatById.set(group.id, chat)
      }
    } catch (err) {
      if (signal?.aborted) throw err
    }
  }

  // 3. Merge any local cached matches (handles short queries, partial/half IDs, and archived groups)
  for (const cached of cachedGroups) {
    if (matchesGroupSearch(cached, trimmed) && !results.has(cached.id)) {
      results.set(cached.id, cached)
    }
  }

  return {
    groups: Array.from(results.values()),
    chatById,
  }
}

export async function fetchOwnMessageCount(
  client: TelegramClient,
  chatId: number,
  options: {
    signal?: AbortSignal
    onFloodWait?: (seconds: number) => void
  } = {},
): Promise<number> {
  const res = await withFloodWaitRetry(
    () =>
      client.searchMessages({
        chatId,
        fromUser: 'me',
        limit: 1,
      }),
    {
      signal: options.signal,
      onFloodWait: options.onFloodWait,
    },
  )
  return res.total
}

export async function fetchGroupAvatarUrl(
  accountId: string,
  client: TelegramClient,
  chatOrId: Chat | number,
): Promise<string | null> {
  try {
    const chat = typeof chatOrId === 'number' ? await client.getChat(chatOrId) : chatOrId
    const photo = chat.photo?.big ?? chat.photo?.small
    if (!photo) return null
    return loadAvatarObjectUrl(accountId, `chat:${chat.id}`, client, photo)
  } catch {
    return null
  }
}
