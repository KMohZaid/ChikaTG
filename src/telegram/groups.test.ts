import type { Peer } from '@mtcute/web'
import { describe, expect, it } from 'vitest'
import { classifyEligibleGroup } from './groups'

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
