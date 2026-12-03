import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearCachedGroups,
  loadCachedGroups,
  saveCachedGroups,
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
})
