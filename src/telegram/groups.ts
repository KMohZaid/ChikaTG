import type { Chat, Peer, TelegramClient } from '@mtcute/web'
import { uint8ToBase64 } from '../lib/utils'
import { loadAvatarObjectUrl } from './client-manager'
import type { EligibleGroup, GroupKind } from './types'

export interface GroupSourceRef {
  group: EligibleGroup
  chat: Chat
}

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

export async function fetchEligibleGroups(
  client: TelegramClient,
  options: {
    includeArchived: boolean
    signal?: AbortSignal
    onBatch?: (groups: EligibleGroup[]) => void
  },
): Promise<{ groups: EligibleGroup[]; chatById: Map<number, Chat> }> {
  const { includeArchived, signal, onBatch } = options
  const seenIds = new Set<number>()
  const groups: EligibleGroup[] = []
  const chatById = new Map<number, Chat>()

  for await (const dialog of client.iterDialogs({
    archived: includeArchived ? 'keep' : 'exclude',
  })) {
    if (signal?.aborted) break

    const group = classifyEligibleGroup(dialog.peer, dialog.isArchived)
    if (!group || seenIds.has(group.id)) continue

    seenIds.add(group.id)
    groups.push(group)
    chatById.set(group.id, dialog.peer as Chat)

    if (groups.length % 12 === 0) {
      onBatch?.([...groups])
    }
  }

  onBatch?.([...groups])
  return { groups, chatById }
}

export async function fetchOwnMessageCount(
  client: TelegramClient,
  chatId: number,
): Promise<number> {
  const res = await client.searchMessages({
    chatId,
    fromUser: 'me',
    limit: 1,
  })
  return res.total
}

export async function fetchGroupAvatarUrl(
  accountId: string,
  client: TelegramClient,
  chat: Chat,
): Promise<string | null> {
  const small = chat.photo?.small
  if (!small) return null
  return loadAvatarObjectUrl(accountId, `chat:${chat.id}`, client, small)
}
