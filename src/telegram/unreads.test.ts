import { Long, tl, type TelegramClient } from '@mtcute/web'
import { describe, expect, it, vi } from 'vitest'
import {
  buildTelegramMessageLink,
  fetchUnreadMessagesForDialog,
  markDialogUnreadsAsRead,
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
})
