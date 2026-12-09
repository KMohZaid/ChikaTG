import {
  Message,
  PeersIndex,
  type FileDownloadLocation,
  type TelegramClient,
  type tl,
} from '@mtcute/web'
import { withFloodWaitRetry } from './flood-wait'
import type { CachedDialog } from './types'

export type UnreadMetric = 'mentions' | 'messages' | 'reactions' | 'pollVotes'

export type UnreadMediaKind =
  | 'none'
  | 'photo'
  | 'video'
  | 'audio'
  | 'voice'
  | 'document'
  | 'sticker'
  | 'poll'
  | 'other'

export interface UnreadReactionEntry {
  emoji: string
  isCustomEmoji: boolean
  reactorId: number
  reactorName: string
  reactorUsername: string | null
  date: Date
}

export interface UnreadMessageItem {
  id: number
  date: Date
  text: string
  senderId: number | null
  senderName: string
  senderUsername: string | null
  senderPhotoLocation: FileDownloadLocation | null
  topicId: number | null
  mediaKind: UnreadMediaKind
  mediaLabel: string | null
  mediaLocation: FileDownloadLocation | null
  pollQuestion: string | null
  unreadReactions: UnreadReactionEntry[]
  reactionSummary: Array<{ emoji: string; count: number }>
}

export interface UnreadFetchResult {
  items: UnreadMessageItem[]
  topicsById: Record<number, string>
  totalCount: number
}

export function buildTelegramMessageLink(
  dialog: Pick<CachedDialog, 'id' | 'username'>,
  messageId: number,
): string {
  if (dialog.username) {
    return `https://t.me/${dialog.username}/${messageId}`
  }
  const bareId = String(dialog.id).replace(/^-100/, '').replace(/^-/, '')
  return `https://t.me/c/${bareId}/${messageId}`
}

function mapMessageToUnreadItem(msg: Message, isForum: boolean): UnreadMessageItem {
  const sender = msg.sender
  const senderName =
    sender.type === 'user'
      ? sender.displayName || sender.username || 'Telegram User'
      : sender.title || sender.username || 'Group'
  const senderUsername = sender.username ?? null
  const senderPhotoLocation = sender.photo?.big ?? sender.photo?.small ?? null

  const topicId = isForum ? (msg.replyToMessage?.threadId ?? 1) : null

  let mediaKind: UnreadMediaKind = 'none'
  let mediaLabel: string | null = null
  let mediaLocation: FileDownloadLocation | null = null
  let pollQuestion: string | null = null

  const media = msg.media
  if (media) {
    switch (media.type) {
      case 'photo':
        mediaKind = 'photo'
        mediaLabel = 'Photo'
        mediaLocation = media
        break
      case 'video':
        mediaKind = 'video'
        mediaLabel = media.fileName ?? 'Video'
        mediaLocation = media.thumbnails.at(-1) ?? null
        break
      case 'audio':
        mediaKind = 'audio'
        mediaLabel = media.fileName ?? 'Audio'
        mediaLocation = media.thumbnails.at(-1) ?? null
        break
      case 'voice':
        mediaKind = 'voice'
        mediaLabel = 'Voice message'
        break
      case 'document':
        mediaKind = 'document'
        mediaLabel = media.fileName ?? 'Document'
        mediaLocation = media.thumbnails.at(-1) ?? null
        break
      case 'sticker':
        mediaKind = 'sticker'
        mediaLabel = 'Sticker'
        mediaLocation = media.thumbnails.at(-1) ?? media
        break
      case 'poll':
        mediaKind = 'poll'
        mediaLabel = 'Poll'
        pollQuestion = media.question
        break
      default:
        mediaKind = 'other'
        mediaLabel = media.type
        break
    }
  }

  return {
    id: msg.id,
    date: msg.date,
    text: msg.text,
    senderId: sender.id ?? null,
    senderName,
    senderUsername,
    senderPhotoLocation,
    topicId,
    mediaKind,
    mediaLabel,
    mediaLocation,
    pollQuestion,
    unreadReactions: extractUnreadReactions(msg),
    reactionSummary: extractReactionSummary(msg),
  }
}

function formatTlReaction(reaction: tl.TypeReaction): { emoji: string; isCustomEmoji: boolean } {
  if (reaction._ === 'reactionEmoji') {
    return { emoji: reaction.emoticon, isCustomEmoji: false }
  }
  if (reaction._ === 'reactionPaid') {
    return { emoji: '⭐', isCustomEmoji: false }
  }
  if (reaction._ === 'reactionCustomEmoji') {
    return { emoji: '✨', isCustomEmoji: true }
  }
  return { emoji: '👍', isCustomEmoji: false }
}

function extractUnreadReactions(msg: Message): UnreadReactionEntry[] {
  const recent = msg.reactions?.recentReactions ?? []
  return recent
    .filter((r) => r.unread)
    .map((r) => {
      const { emoji, isCustomEmoji } = formatTlReaction(r.raw.reaction)
      const peer = r.peer
      const reactorName =
        peer.type === 'user'
          ? peer.displayName || peer.username || 'Telegram User'
          : peer.title || peer.username || 'Chat'
      return {
        emoji,
        isCustomEmoji,
        reactorId: r.peerId,
        reactorName,
        reactorUsername: peer.username ?? null,
        date: new Date(r.raw.date * 1000),
      }
    })
}

function extractReactionSummary(msg: Message): Array<{ emoji: string; count: number }> {
  const results = msg.reactions?.reactions ?? []
  return results.map((rc) => ({
    emoji: formatTlReaction(rc.raw.reaction).emoji,
    count: rc.count,
  }))
}

export async function fetchUnreadMessagesForDialog(
  client: TelegramClient,
  dialog: Pick<CachedDialog, 'id' | 'kind'>,
  metric: Exclude<UnreadMetric, 'messages'>,
  options: {
    signal?: AbortSignal
    limit?: number
    onFloodWait?: (seconds: number) => void
  } = {},
): Promise<UnreadFetchResult> {
  const { signal, limit = 100, onFloodWait } = options
  const isForum = dialog.kind === 'forum'
  const items: UnreadMessageItem[] = []
  const seenIds = new Set<number>()
  let totalCount: number | null = null

  if (metric === 'pollVotes') {
    let offset = 0
    while (items.length < limit) {
      if (signal?.aborted) break
      const page = await withFloodWaitRetry(
        () => client.getUnreadPollVotes(dialog.id, { offset, limit: Math.min(50, limit - items.length) }),
        { signal, onFloodWait },
      )
      if (totalCount === null) {
        totalCount = page.total
      }
      if (page.length === 0) break
      for (const msg of page) {
        if (!seenIds.has(msg.id)) {
          seenIds.add(msg.id)
          items.push(mapMessageToUnreadItem(msg, isForum))
        }
      }
      if (!page.next || page.length < 50) break
      offset = page.next
    }
  } else {
    const peer = await withFloodWaitRetry(() => client.resolvePeer(dialog.id), {
      signal,
      onFloodWait,
    })
    let offsetId = 0

    while (items.length < limit) {
      if (signal?.aborted) break
      const raw: tl.messages.TypeMessages = await withFloodWaitRetry(
        () =>
          metric === 'mentions'
            ? client.call({
                _: 'messages.getUnreadMentions',
                peer,
                offsetId,
                addOffset: 0,
                limit: Math.min(50, limit - items.length),
                maxId: 0,
                minId: 0,
              })
            : client.call({
                _: 'messages.getUnreadReactions',
                peer,
                offsetId,
                addOffset: 0,
                limit: Math.min(50, limit - items.length),
                maxId: 0,
                minId: 0,
              }),
        { signal, onFloodWait },
      )

      if (raw._ === 'messages.messagesNotModified') break

      if (totalCount === null) {
        if (raw._ === 'messages.messages') {
          totalCount = raw.messages.filter((m) => m._ !== 'messageEmpty').length
        } else {
          totalCount = raw.count
        }
      }

      const peers = PeersIndex.from(raw)
      const msgs = raw.messages
        .filter((m): m is Exclude<tl.TypeMessage, tl.RawMessageEmpty> => m._ !== 'messageEmpty')
        .map((m) => new Message(m, peers))

      if (msgs.length === 0) break

      for (const msg of msgs) {
        if (!seenIds.has(msg.id)) {
          seenIds.add(msg.id)
          items.push(mapMessageToUnreadItem(msg, isForum))
        }
      }

      const lastId = msgs[msgs.length - 1].id
      if (lastId === offsetId || msgs.length < 50) break
      offsetId = lastId
    }
  }

  const topicsById: Record<number, string> = {}
  if (isForum && items.length > 0 && !signal?.aborted) {
    const topicIds = Array.from(
      new Set(items.map((item) => item.topicId).filter((id): id is number => id !== null && id > 0)),
    )
    if (topicIds.length > 0) {
      try {
        const topics = await withFloodWaitRetry(
          () => client.getForumTopicsById(dialog.id, topicIds),
          { signal, onFloodWait },
        )
        topicIds.forEach((id, idx) => {
          const topic = topics[idx]
          if (topic?.title) {
            topicsById[id] = topic.title
          } else if (id === 1) {
            topicsById[id] = 'General'
          }
        })
      } catch {
        // Fallback labels remain graceful if forum topic titles fail to resolve
      }
    }
  }

  return {
    items,
    topicsById,
    totalCount: totalCount !== null ? Math.max(totalCount, items.length) : items.length,
  }
}

export async function markDialogUnreadsAsRead(
  client: TelegramClient,
  dialogId: number,
  metric: UnreadMetric,
  options: {
    signal?: AbortSignal
    onFloodWait?: (seconds: number) => void
  } = {},
): Promise<void> {
  const { signal, onFloodWait } = options
  if (metric === 'mentions') {
    const peer = await withFloodWaitRetry(() => client.resolvePeer(dialogId), {
      signal,
      onFloodWait,
    })
    await withFloodWaitRetry(() => client.call({ _: 'messages.readMentions', peer }), {
      signal,
      onFloodWait,
    })
    return
  }

  if (metric === 'reactions') {
    await withFloodWaitRetry(() => client.readReactions(dialogId), { signal, onFloodWait })
    return
  }

  if (metric === 'pollVotes') {
    await withFloodWaitRetry(() => client.readPollVotes(dialogId), { signal, onFloodWait })
    return
  }

  await withFloodWaitRetry(() => client.readHistory(dialogId), { signal, onFloodWait })
}
