import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearCachedGroups,
  clearTelegramGroupBackup,
  loadCachedGroups,
  loadCachedSentCounts,
  preserveGroupsForTelegramUser,
  restoreGroupsForTelegramUser,
  saveCachedGroups,
  saveCachedSentCounts,
  upsertCachedGroups,
} from './group-cache'
import type { EligibleGroup } from './types'

const g1: EligibleGroup = {
  id: -1001,
  title: 'Group One',
  username: 'groupone',
  kind: 'supergroup',
  membersCount: 10,
  isArchived: false,
  thumbDataUrl: null,
  hasPhoto: false,
}

const g2: EligibleGroup = {
  id: -1002,
  title: 'Archived Forum',
  username: null,
  kind: 'forum',
  membersCount: 45,
  isArchived: true,
  thumbDataUrl: null,
  hasPhoto: false,
}

describe('group-cache', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves, loads, upserts, and clears groups per account', () => {
    saveCachedGroups('acc-a', [g1])
    expect(loadCachedGroups('acc-a')?.groups).toHaveLength(1)
    expect(loadCachedGroups('acc-b')).toBeNull()

    upsertCachedGroups('acc-a', [g2, { ...g1, title: 'Group One Updated' }])
    const loaded = loadCachedGroups('acc-a')
    expect(loaded?.groups).toHaveLength(2)
    expect(loaded?.groups.find((g) => g.id === -1001)?.title).toBe('Group One Updated')
    expect(loaded?.groups.find((g) => g.id === -1002)?.isArchived).toBe(true)

    clearCachedGroups('acc-a')
    expect(loadCachedGroups('acc-a')).toBeNull()
  })

  it('preserves and restores cached groups across expired sessions and duplicate account IDs', () => {
    saveCachedGroups('old-acc', [g1])
    preserveGroupsForTelegramUser('old-acc', 999)
    clearCachedGroups('old-acc')

    saveCachedGroups('dup-acc', [g2])

    const restored = restoreGroupsForTelegramUser('new-acc', 999, ['dup-acc'])
    expect(restored?.groups).toHaveLength(2)
    expect(loadCachedGroups('new-acc')?.groups.map((g) => g.id)).toEqual(
      expect.arrayContaining([-1001, -1002]),
    )

    // Backup is consumed after restore, and explicit clear removes any pending backup
    saveCachedGroups('new-acc', [g1])
    preserveGroupsForTelegramUser('new-acc', 999)
    clearTelegramGroupBackup(999)
    expect(restoreGroupsForTelegramUser('fresh-acc', 999)).toBeNull()

    saveCachedSentCounts('acc-s', { [-1001]: 15, [-1002]: 0 })
    expect(loadCachedSentCounts('acc-s')).toEqual({ [-1001]: 15, [-1002]: 0 })
    clearCachedGroups('acc-s')
    expect(loadCachedSentCounts('acc-s')).toEqual({})
  })
})
