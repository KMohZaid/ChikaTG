import { Long, tl, type TelegramClient } from '@mtcute/web'
import { describe, expect, it, vi } from 'vitest'
import {
  buildTelegramMessageLink,
  fetchPollVotesForMessage,
  fetchUnreadMessagesForDialog,
  getCachedUnreadFetch,
  invalidateCachedUnreadFetch,
  markDialogUnreadsAsRead,
  markSingleMessageContentsAsRead,
  setCachedUnreadFetch,
  UNREAD_FETCH_CACHE_TTL_MS,
} from './unreads'

describe('unreads', () => {
  it('builds message links for public and private groups', () => {
    expect(buildTelegramMessageLink({ id: -10012345, username: 'mygroup' }, 456)).toBe(
      'https://t.me/mygroup/456',
    )
    expect(buildTelegramMessageLink({ id: -10012345, username: null }, 456)).toBe(
      'https://t.me/c/12345/456',
    )
  })

  it('fetches unread mentions and resolves forum topic titles', async () => {
    const rawMsg: tl.RawMessage = {
      _: 'message',
      id: 77,
      peerId: { _: 'peerChannel', channelId: 12345 },
      fromId: { _: 'peerUser', userId: 99 },
      date: 1700000000,
      message: 'Hey @user check this',
      replyTo: {
        _: 'messageReplyHeader',
        replyToMsgId: 10,
        replyToTopId: 10,
        forumTopic: true,
      },
    }

    const rawUser: tl.RawUser = {
      _: 'user',
      id: 99,
      firstName: 'Chika',
      username: 'chika_f',
      accessHash: Long.fromNumber(99),
    }

    const rawChannel: tl.RawChannel = {
      _: 'channel',
      id: 12345,
      title: 'Forum Group',
      accessHash: Long.fromNumber(12345),
      date: 1700000000,
      megagroup: true,
      forum: true,
      photo: { _: 'chatPhotoEmpty' },
    }

    const fakeClient = {
      resolvePeer: vi.fn(async () => ({
        _: 'inputPeerChannel',
        channelId: 12345,
        accessHash: Long.fromNumber(12345),
      })),
      call: vi.fn(async () => ({
        _: 'messages.messages',
        messages: [rawMsg],
        chats: [rawChannel],
        users: [rawUser],
      })),
      getForumTopicsById: vi.fn(async () => [{ id: 10, title: 'Bug Reports' }]),
    } as unknown as TelegramClient

    const res = await fetchUnreadMessagesForDialog(
      fakeClient,
      { id: -10012345, kind: 'forum' },
      'mentions',
    )

    expect(res.items).toHaveLength(1)
    expect(res.totalCount).toBe(1)
    expect(res.items[0].id).toBe(77)
    expect(res.items[0].senderName).toBe('Chika')
    expect(res.items[0].senderUsername).toBe('chika_f')
    expect(res.items[0].topicId).toBe(10)
    expect(res.topicsById[10]).toBe('Bug Reports')
  })

  it('extracts unread reactions with emoji and reactor info', async () => {
    const rawMsg: tl.RawMessage = {
      _: 'message',
      id: 88,
      peerId: { _: 'peerChannel', channelId: 12345 },
      fromId: { _: 'peerUser', userId: 1 },
      date: 1700000000,
      message: 'My message',
      reactions: {
        _: 'messageReactions',
        canSeeList: true,
        results: [
          {
            _: 'reactionCount',
            reaction: { _: 'reactionEmoji', emoticon: '🔥' },
            count: 2,
          },
        ],
        recentReactions: [
          {
            _: 'messagePeerReaction',
            unread: true,
            date: 1700000100,
            peerId: { _: 'peerUser', userId: 99 },
            reaction: { _: 'reactionEmoji', emoticon: '🔥' },
          },
          {
            _: 'messagePeerReaction',
            unread: false,
            date: 1700000050,
            peerId: { _: 'peerUser', userId: 100 },
            reaction: { _: 'reactionEmoji', emoticon: '👍' },
          },
        ],
      },
    }

    const rawUser99: tl.RawUser = {
      _: 'user',
      id: 99,
      firstName: 'Chika',
      username: 'chika_f',
      accessHash: Long.fromNumber(99),
    }

    const rawUser1: tl.RawUser = {
      _: 'user',
      id: 1,
      firstName: 'Me',
      accessHash: Long.fromNumber(1),
    }

    const fakeClient = {
      resolvePeer: vi.fn(async () => ({
        _: 'inputPeerChannel',
        channelId: 12345,
        accessHash: Long.fromNumber(12345),
      })),
      call: vi.fn(async () => ({
        _: 'messages.messages',
        messages: [rawMsg],
        chats: [],
        users: [rawUser1, rawUser99],
      })),
    } as unknown as TelegramClient

    const res = await fetchUnreadMessagesForDialog(
      fakeClient,
      { id: -10012345, kind: 'supergroup' },
      'reactions',
    )

    expect(res.items[0].unreadReactions).toHaveLength(1)
    expect(res.items[0].unreadReactions[0]).toMatchObject({
      emoji: '🔥',
      reactorId: 99,
      reactorName: 'Chika',
      reactorUsername: 'chika_f',
    })
  })

  it('marks mentions, reactions, poll votes, and history as read', async () => {
    const resolvePeer = vi.fn(async () => ({ _: 'inputPeerChat', chatId: 1 }))
    const call = vi.fn(async () => ({ _: 'messages.affectedHistory', pts: 1, ptsCount: 1, offset: 0 }))
    const readReactions = vi.fn(async () => {})
    const readPollVotes = vi.fn(async () => {})
    const readHistory = vi.fn(async () => {})

    const client = {
      resolvePeer,
      call,
      readReactions,
      readPollVotes,
      readHistory,
    } as unknown as TelegramClient

    await markDialogUnreadsAsRead(client, -1001, 'mentions')
    expect(call).toHaveBeenCalledWith(expect.objectContaining({ _: 'messages.readMentions' }))

    await markDialogUnreadsAsRead(client, -1001, 'reactions')
    expect(readReactions).toHaveBeenCalledWith(-1001)

    await markDialogUnreadsAsRead(client, -1001, 'pollVotes')
    expect(readPollVotes).toHaveBeenCalledWith(-1001)

    await markDialogUnreadsAsRead(client, -1001, 'messages')
    expect(readHistory).toHaveBeenCalledWith(-1001)
  })

  it('marks single message contents as read via channels.readMessageContents or messages.readMessageContents', async () => {
    const channelCall = vi.fn(async () => true)
    const channelClient = {
      resolvePeer: vi.fn(async () => ({
        _: 'inputPeerChannel',
        channelId: 12345,
        accessHash: Long.fromNumber(99),
      })),
      call: channelCall,
    } as unknown as TelegramClient

    await markSingleMessageContentsAsRead(channelClient, -10012345, 777)
    expect(channelCall).toHaveBeenCalledWith({
      _: 'channels.readMessageContents',
      channel: { _: 'inputChannel', channelId: 12345, accessHash: Long.fromNumber(99) },
      id: [777],
    })

    const basicCall = vi.fn(async () => ({ _: 'messages.affectedMessages', pts: 1, ptsCount: 1 }))
    const basicClient = {
      resolvePeer: vi.fn(async () => ({ _: 'inputPeerChat', chatId: 55 })),
      call: basicCall,
    } as unknown as TelegramClient

    await markSingleMessageContentsAsRead(basicClient, -55, 888)
    expect(basicCall).toHaveBeenCalledWith({
      _: 'messages.readMessageContents',
      id: [888],
    })
  })

  it('fetches poll voters and maps chosen options', async () => {
    const client = {
      resolvePeer: vi.fn(async () => ({
        _: 'inputPeerChannel',
        channelId: 12345,
        accessHash: Long.fromNumber(99),
      })),
      call: vi.fn(async () => ({
        _: 'messages.votesList',
        count: 1,
        votes: [
          {
            _: 'messagePeerVote',
            peer: { _: 'peerUser', userId: 42 },
            option: new Uint8Array([0x30]),
            date: 1700000100,
          },
        ],
        chats: [],
        users: [
          {
            _: 'user',
            id: 42,
            firstName: 'Chika',
            username: 'chika_f',
            accessHash: Long.fromNumber(42),
          },
        ],
      })),
    } as unknown as TelegramClient

    const res = await fetchPollVotesForMessage(client, -10012345, 500)
    expect(res.count).toBe(1)
    expect(res.voters[0]).toMatchObject({
      voterId: 42,
      voterName: 'Chika',
      voterUsername: 'chika_f',
      optionDataHexes: ['30'],
    })
  })

  it('caches unread fetch results for 30 minutes and supports invalidation', () => {
    const sample = { items: [], topicsById: {}, totalCount: 0 }
    const t0 = 1_700_000_000_000

    setCachedUnreadFetch('acc-1', -1001, 'mentions', sample, t0)
    expect(
      getCachedUnreadFetch('acc-1', -1001, 'mentions', t0 + UNREAD_FETCH_CACHE_TTL_MS - 1000)?.result,
    ).toEqual(sample)

    expect(
      getCachedUnreadFetch('acc-1', -1001, 'mentions', t0 + UNREAD_FETCH_CACHE_TTL_MS + 1),
    ).toBeNull()

    setCachedUnreadFetch('acc-1', -1001, 'mentions', sample, t0)
    invalidateCachedUnreadFetch('acc-1', -1001, 'mentions')
    expect(getCachedUnreadFetch('acc-1', -1001, 'mentions', t0 + 1000)).toBeNull()
  })
})
