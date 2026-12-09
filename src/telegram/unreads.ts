import {
  Long,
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
  customEmojiId?: string
  reactorId: number
  reactorName: string
  reactorUsername: string | null
  date: Date
}

export type CustomEmojiMedia =
  | { kind: 'lottie'; animationData: Record<string, unknown>; fallbackEmoji: string }
  | { kind: 'video'; url: string; fallbackEmoji: string }
  | { kind: 'image'; url: string; fallbackEmoji: string }

export interface UnreadPollOption {
  text: string
  voters: number
  chosen: boolean
  dataHex: string
}

export interface UnreadPollInfo {
  question: string
  totalVoters: number
  isPublic: boolean
  isQuiz: boolean
  isMultiple: boolean
  hasUnreadVotes: boolean
  options: UnreadPollOption[]
}

export interface PollVoterEntry {
  voterId: number
  voterName: string
  voterUsername: string | null
  optionDataHexes: string[]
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
  pollInfo: UnreadPollInfo | null
  unreadReactions: UnreadReactionEntry[]
  reactionSummary: Array<{ emoji: string; count: number }>
}

export interface UnreadFetchResult {
  items: UnreadMessageItem[]
  topicsById: Record<number, string>
  totalCount: number
}

export const UNREAD_FETCH_CACHE_TTL_MS = 30 * 60 * 1000

const unreadFetchCache = new Map<
  string,
  { fetchedAt: number; result: UnreadFetchResult }
>()

function getUnreadFetchCacheKey(
  accountId: string,
  dialogId: number,
  metric: Exclude<UnreadMetric, 'messages'>,
): string {
  return `${accountId}:${dialogId}:${metric}`
}

export function getCachedUnreadFetch(
  accountId: string,
  dialogId: number,
  metric: Exclude<UnreadMetric, 'messages'>,
  now = Date.now(),
): { fetchedAt: number; result: UnreadFetchResult } | null {
  const key = getUnreadFetchCacheKey(accountId, dialogId, metric)
  const entry = unreadFetchCache.get(key)
  if (!entry) return null
  if (now - entry.fetchedAt > UNREAD_FETCH_CACHE_TTL_MS) {
    unreadFetchCache.delete(key)
    return null
  }
  return entry
}

export function setCachedUnreadFetch(
  accountId: string,
  dialogId: number,
  metric: Exclude<UnreadMetric, 'messages'>,
  result: UnreadFetchResult,
  now = Date.now(),
): void {
  unreadFetchCache.set(getUnreadFetchCacheKey(accountId, dialogId, metric), {
    fetchedAt: now,
    result,
  })
}

export function invalidateCachedUnreadFetch(
  accountId: string,
  dialogId: number,
  metric: Exclude<UnreadMetric, 'messages'>,
): void {
  unreadFetchCache.delete(getUnreadFetchCacheKey(accountId, dialogId, metric))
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

function bytesToHex(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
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
  let pollInfo: UnreadPollInfo | null = null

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
        pollInfo = {
          question: media.question,
          totalVoters: media.voters,
          isPublic: media.isPublic,
          isQuiz: media.isQuiz,
          isMultiple: media.isMultiple,
          hasUnreadVotes: media.hasUnreadVotes,
          options: media.answers.map((ans) => ({
            text: ans.text,
            voters: ans.voters,
            chosen: ans.chosen,
            dataHex: bytesToHex(ans.data),
          })),
        }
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
    pollInfo,
    unreadReactions: extractUnreadReactions(msg),
    reactionSummary: extractReactionSummary(msg),
  }
}

function normalizeStandardEmoji(raw: string): string {
  // Telegram stores some heart/symbol emojis without FE0F, which causes monochrome glyph rendering
  if (raw === '\u2764') return '\u2764\uFE0F'
  return raw
}

function formatTlReaction(reaction: tl.TypeReaction): {
  emoji: string
  isCustomEmoji: boolean
  customEmojiId?: string
} {
  if (reaction._ === 'reactionEmoji') {
    return { emoji: normalizeStandardEmoji(reaction.emoticon), isCustomEmoji: false }
  }
  if (reaction._ === 'reactionPaid') {
    return { emoji: '⭐', isCustomEmoji: false }
  }
  if (reaction._ === 'reactionCustomEmoji') {
    return {
      emoji: '✨',
      isCustomEmoji: true,
      customEmojiId: reaction.documentId.toString(),
    }
  }
  return { emoji: '👍', isCustomEmoji: false }
}

function extractUnreadReactions(msg: Message): UnreadReactionEntry[] {
  const recent = msg.reactions?.recentReactions ?? []
  return recent
    .filter((r) => r.unread)
    .map((r) => {
      const { emoji, isCustomEmoji, customEmojiId } = formatTlReaction(r.raw.reaction)
      const peer = r.peer
      const reactorName =
        peer.type === 'user'
          ? peer.displayName || peer.username || 'Telegram User'
          : peer.title || peer.username || 'Chat'
      return {
        emoji,
        isCustomEmoji,
        customEmojiId,
        reactorId: r.peerId,
        reactorName,
        reactorUsername: peer.username ?? null,
        date: new Date(r.raw.date * 1000),
      }
    })
}

const customEmojiCache = new Map<string, CustomEmojiMedia>()

async function gunzipToString(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

export async function fetchCustomEmojiMediaMap(
  client: TelegramClient,
  customEmojiIds: string[],
  options: { signal?: AbortSignal } = {},
): Promise<Record<string, CustomEmojiMedia>> {
  const result: Record<string, CustomEmojiMedia> = {}
  const missingIds: string[] = []

  for (const id of new Set(customEmojiIds)) {
    const cached = customEmojiCache.get(id)
    if (cached) {
      result[id] = cached
    } else {
      missingIds.push(id)
    }
  }

  if (missingIds.length === 0 || options.signal?.aborted) {
    return result
  }

  try {
    const longIds = missingIds.map((id) => Long.fromString(id))
    const stickers = await client.getCustomEmojis(longIds)
    for (let i = 0; i < missingIds.length; i++) {
      if (options.signal?.aborted) break
      const id = missingIds[i]
      const sticker = stickers[i]
      if (!sticker) continue

      try {
        const buf = await client.downloadAsBuffer(sticker)
        if (options.signal?.aborted) break
        const fallbackEmoji = sticker.emoji ? normalizeStandardEmoji(sticker.emoji) : '✨'

        if (sticker.sourceType === 'animated' && typeof DecompressionStream !== 'undefined') {
          const jsonStr = await gunzipToString(buf)
          const animationData = JSON.parse(jsonStr) as Record<string, unknown>
          const media: CustomEmojiMedia = { kind: 'lottie', animationData, fallbackEmoji }
          customEmojiCache.set(id, media)
          result[id] = media
        } else if (sticker.sourceType === 'video') {
          const copy = new Uint8Array(buf.byteLength)
          copy.set(buf)
          const url = URL.createObjectURL(new Blob([copy], { type: 'video/webm' }))
          const media: CustomEmojiMedia = { kind: 'video', url, fallbackEmoji }
          customEmojiCache.set(id, media)
          result[id] = media
        } else {
          const copy = new Uint8Array(buf.byteLength)
          copy.set(buf)
          const url = URL.createObjectURL(new Blob([copy], { type: 'image/webp' }))
          const media: CustomEmojiMedia = { kind: 'image', url, fallbackEmoji }
          customEmojiCache.set(id, media)
          result[id] = media
        }
      } catch {
        // Fallback to static emoji if a single custom emoji fails to download/decode
      }
    }
  } catch {
    // Graceful fallback if getCustomEmojis fails
  }

  return result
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

export async function markSingleMessageContentsAsRead(
  client: TelegramClient,
  dialogId: number,
  messageId: number,
  options: {
    signal?: AbortSignal
    onFloodWait?: (seconds: number) => void
  } = {},
): Promise<void> {
  const { signal, onFloodWait } = options
  const peer = await withFloodWaitRetry(() => client.resolvePeer(dialogId), {
    signal,
    onFloodWait,
  })

  if (peer._ === 'inputPeerChannel') {
    await withFloodWaitRetry(
      () =>
        client.call({
          _: 'channels.readMessageContents',
          channel: {
            _: 'inputChannel',
            channelId: peer.channelId,
            accessHash: peer.accessHash,
          },
          id: [messageId],
        }),
      { signal, onFloodWait },
    )
    return
  }

  await withFloodWaitRetry(
    () =>
      client.call({
        _: 'messages.readMessageContents',
        id: [messageId],
      }),
    { signal, onFloodWait },
  )
}

export async function fetchPollVotesForMessage(
  client: TelegramClient,
  dialogId: number,
  messageId: number,
  options: {
    signal?: AbortSignal
    limit?: number
    onFloodWait?: (seconds: number) => void
  } = {},
): Promise<{ count: number; voters: PollVoterEntry[] }> {
  const { signal, limit = 100, onFloodWait } = options
  const peer = await withFloodWaitRetry(() => client.resolvePeer(dialogId), {
    signal,
    onFloodWait,
  })

  const res = await withFloodWaitRetry(
    () =>
      client.call({
        _: 'messages.getPollVotes',
        peer,
        id: messageId,
        limit,
      }),
    { signal, onFloodWait },
  )

  const userMap = new Map<number, tl.RawUser>()
  for (const u of res.users) {
    if (u._ === 'user') userMap.set(u.id, u)
  }
  const chatMap = new Map<number, tl.TypeChat>()
  for (const c of res.chats) {
    if ('id' in c) chatMap.set(c.id, c)
  }

  const voters: PollVoterEntry[] = res.votes.map((vote) => {
    let voterId = 0
    let voterName = 'Telegram User'
    let voterUsername: string | null = null

    if (vote.peer._ === 'peerUser') {
      voterId = vote.peer.userId
      const u = userMap.get(voterId)
      if (u) {
        voterName = [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || 'User'
        voterUsername = u.username ?? null
      }
    } else if (vote.peer._ === 'peerChannel' || vote.peer._ === 'peerChat') {
      voterId =
        vote.peer._ === 'peerChannel' ? vote.peer.channelId : vote.peer.chatId
      const c = chatMap.get(voterId)
      if (c && 'title' in c) {
        voterName = c.title || 'Chat'
        voterUsername = 'username' in c && typeof c.username === 'string' ? c.username : null
      }
    }

    let optionDataHexes: string[] = []
    if (vote._ === 'messagePeerVote') {
      optionDataHexes = [bytesToHex(vote.option)]
    } else if (vote._ === 'messagePeerVoteMultiple') {
      optionDataHexes = vote.options.map((opt) => bytesToHex(opt))
    }

    return {
      voterId,
      voterName,
      voterUsername,
      optionDataHexes,
      date: new Date(vote.date * 1000),
    }
  })

  return {
    count: res.count,
    voters,
  }
}
