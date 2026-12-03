import { Long, tl, type Peer, type TelegramClient } from '@mtcute/web'
import { describe, expect, it, vi } from 'vitest'
import {
  classifyEligibleGroup,
  fetchAllGroupsResumable,
  lookupGroupByInput,
  matchesGroupSearch,
  parseGroupLookupInput,
} from './groups'
import type { EligibleGroup } from './types'

function makeFakeChatPeer(overrides: Record<string, unknown>): Peer {
  return {
    type: 'chat',
    id: -1001234,
    title: 'Sample Chat',
    username: null,
    chatType: 'supergroup',
    isForum: false,
    isBanned: false,
    membersCount: 42,
    photo: null,
    raw: { _: 'channel', id: 1234 },
    ...overrides,
  } as unknown as Peer
}

describe('classifyEligibleGroup', () => {
  it('keeps basic groups, supergroups, and forum supergroups', () => {
    const basic = classifyEligibleGroup(
      makeFakeChatPeer({
        id: -555,
        chatType: 'group',
        raw: { _: 'chat', id: 555 },
      }),
      false,
    )
    const supergroup = classifyEligibleGroup(
      makeFakeChatPeer({ id: -1001, chatType: 'supergroup' }),
      true,
    )
    const forum = classifyEligibleGroup(
      makeFakeChatPeer({ id: -1002, chatType: 'supergroup', isForum: true }),
      false,
    )

    expect(basic?.kind).toBe('group')
    expect(supergroup?.kind).toBe('supergroup')
    expect(supergroup?.isArchived).toBe(true)
    expect(forum?.kind).toBe('forum')
  })

  it('rejects private DMs, bots, broadcast channels, gigagroups, monoforums, banned, and deactivated groups', () => {
    expect(
      classifyEligibleGroup({ type: 'user', id: 123 } as unknown as Peer, false),
    ).toBeNull()
    expect(
      classifyEligibleGroup(makeFakeChatPeer({ chatType: 'channel' }), false),
    ).toBeNull()
    expect(
      classifyEligibleGroup(makeFakeChatPeer({ chatType: 'gigagroup' }), false),
    ).toBeNull()
    expect(
      classifyEligibleGroup(makeFakeChatPeer({ chatType: 'monoforum' }), false),
    ).toBeNull()
    expect(
      classifyEligibleGroup(makeFakeChatPeer({ isBanned: true }), false),
    ).toBeNull()
    expect(
      classifyEligibleGroup(
        makeFakeChatPeer({
          chatType: 'group',
          raw: { _: 'chat', id: 12, deactivated: true },
        }),
        false,
      ),
    ).toBeNull()
  })
})

describe('parseGroupLookupInput', () => {
  it('parses private t.me/c message links into -100 first, then basic/bare IDs', () => {
    expect(parseGroupLookupInput('https://t.me/c/1234/345')).toEqual({
      kind: 'id',
      rawBareId: '1234',
      candidateIds: [-1001234, -1234, 1234],
    })
    expect(parseGroupLookupInput('t.me/c/98765/12/345')).toEqual({
      kind: 'id',
      rawBareId: '98765',
      candidateIds: [-10098765, -98765, 98765],
    })
  })

  it('parses public message links, @usernames, invite links, and raw IDs', () => {
    expect(parseGroupLookupInput('https://t.me/chika_chat/345')).toEqual({
      kind: 'username',
      username: 'chika_chat',
    })
    expect(parseGroupLookupInput('@chika_chat')).toEqual({
      kind: 'username',
      username: 'chika_chat',
    })
    expect(parseGroupLookupInput('https://t.me/+AbCdEf123')).toEqual({
      kind: 'invite',
      link: 'https://t.me/+AbCdEf123',
    })
    expect(parseGroupLookupInput('-1001234')).toEqual({
      kind: 'id',
      rawBareId: '1234',
      candidateIds: [-1001234, -1234, 1234],
    })
    expect(parseGroupLookupInput('1234')).toEqual({
      kind: 'id',
      rawBareId: '1234',
      candidateIds: [-1001234, -1234, 1234],
    })
    expect(parseGroupLookupInput('-1234')).toEqual({
      kind: 'id',
      rawBareId: '1234',
      candidateIds: [-1234, -1001234, 1234],
    })
  })
})

describe('matchesGroupSearch', () => {
  const sampleGroup: EligibleGroup = {
    id: -100123456789,
    title: 'Anime Club Discussions',
    username: 'animeclub_dev',
    kind: 'supergroup',
    membersCount: 150,
    isArchived: false,
    thumbDataUrl: null,
    hasPhoto: false,
  }

  it('matches titles, usernames, full IDs, bare IDs without -100, and partial half IDs', () => {
    expect(matchesGroupSearch(sampleGroup, 'anime')).toBe(true)
    expect(matchesGroupSearch(sampleGroup, '@animeclub')).toBe(true)
    expect(matchesGroupSearch(sampleGroup, '-100123456789')).toBe(true)
    expect(matchesGroupSearch(sampleGroup, '123456789')).toBe(true)
    expect(matchesGroupSearch(sampleGroup, '34567')).toBe(true)
    expect(matchesGroupSearch(sampleGroup, '-10012345')).toBe(true)
    expect(matchesGroupSearch(sampleGroup, '999999')).toBe(false)
  })
})

describe('lookupGroupByInput', () => {
  it('tries -1001234 first and falls back to -1234 / 1234 if -1001234 fails', async () => {
    const getChat = vi.fn(async (id: number) => {
      if (id === -1001234) {
        throw new Error('Not found')
      }
      if (id === -1234) {
        return makeFakeChatPeer({
          id: -1234,
          title: 'Legacy Basic Group',
          chatType: 'group',
          raw: { _: 'chat', id: 1234 },
        })
      }
      throw new Error('Not reached')
    })

    const fakeClient = { getChat } as unknown as TelegramClient
    const res = await lookupGroupByInput(fakeClient, 'https://t.me/c/1234/345')

    expect(getChat).toHaveBeenNthCalledWith(1, -1001234)
    expect(getChat).toHaveBeenNthCalledWith(2, -1234)
    expect(res.group.id).toBe(-1234)
    expect(res.group.kind).toBe('group')
  })
})

describe('fetchAllGroupsResumable', () => {
  it('loads folder 0 and folder 1, labels archived groups, and auto-resumes after FLOOD_WAIT without losing prior pages', async () => {
    const makeChannelChat = (id: number, title: string, megagroup = true): tl.RawChannel => ({
      _: 'channel',
      id,
      title,
      accessHash: Long.fromNumber(id * 10),
      date: 1700000000,
      megagroup,
      broadcast: !megagroup,
      photo: { _: 'chatPhotoEmpty' },
    })

    const makeDialog = (
      peer: tl.TypePeer,
      topMessage: number,
      folderId?: number,
    ): tl.RawDialog => ({
      _: 'dialog',
      peer,
      topMessage,
      readInboxMaxId: topMessage,
      readOutboxMaxId: topMessage,
      unreadCount: 0,
      unreadMentionsCount: 0,
      unreadReactionsCount: 0,
      unreadPollVotesCount: 0,
      notifySettings: { _: 'peerNotifySettings' },
      folderId,
    })

    const makeMessage = (peerId: tl.TypePeer, id: number, date: number): tl.RawMessage => ({
      _: 'message',
      id,
      peerId,
      date,
      message: 'hi',
    })

    let folder0Calls = 0
    const call = vi.fn(async (req: { _: string; folderId?: number; offsetId?: number }) => {
      if (req._ !== 'messages.getDialogs') {
        throw new Error(`Unexpected call ${req._}`)
      }
      if (req.folderId === 0) {
        folder0Calls++
        if (folder0Calls === 1) {
          return {
            _: 'messages.dialogs',
            dialogs: [makeDialog({ _: 'peerChannel', channelId: 101 }, 50)],
            messages: [makeMessage({ _: 'peerChannel', channelId: 101 }, 50, 1700000500)],
            chats: [makeChannelChat(101, 'Active Group')],
            users: [],
          }
        }
        if (folder0Calls === 2) {
          throw new tl.RpcError(420, 'FLOOD_WAIT_2' as never)
        }
        return {
          _: 'messages.dialogs',
          dialogs: [],
          messages: [],
          chats: [],
          users: [],
        }
      }

      if (req.folderId === 1 && (req.offsetId ?? 0) === 0) {
        return {
          _: 'messages.dialogs',
          dialogs: [makeDialog({ _: 'peerChannel', channelId: 202 }, 25, 1)],
          messages: [makeMessage({ _: 'peerChannel', channelId: 202 }, 25, 1700000200)],
          chats: [makeChannelChat(202, 'Archived Group')],
          users: [],
        }
      }

      return {
        _: 'messages.dialogs',
        dialogs: [],
        messages: [],
        chats: [],
        users: [],
      }
    })

    const floodTicks: number[] = []
    const progressSnapshots: EligibleGroup[][] = []

    const fakeClient = { call } as unknown as TelegramClient
    const res = await fetchAllGroupsResumable(fakeClient, {
      pageDelayMs: 0,
      sleep: async () => {},
      onFloodWait: (s) => floodTicks.push(s),
      onProgress: (groups) => progressSnapshots.push(groups),
    })

    expect(floodTicks).toEqual([2, 1, 0])
    expect(progressSnapshots[0].map((g) => g.title)).toEqual(['Active Group'])
    expect(res.groups).toHaveLength(2)
    expect(res.groups.find((g) => g.title === 'Active Group')?.isArchived).toBe(false)
    expect(res.groups.find((g) => g.title === 'Archived Group')?.isArchived).toBe(true)
  })
})
