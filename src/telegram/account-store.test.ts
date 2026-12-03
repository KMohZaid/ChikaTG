import { beforeEach, describe, expect, it } from 'vitest'
import {
  loadAccounts,
  loadActiveAccountId,
  saveAccounts,
  saveActiveAccountId,
} from './account-store'
import type { ConnectedAccount } from './types'

describe('account-store', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('persists and loads multiple connected accounts and active account id', () => {
    const accounts: ConnectedAccount[] = [
      {
        id: 'acc-1',
        telegramId: 1001,
        name: 'Alice',
        username: 'alice',
        phoneNumber: '12342341532',
        presetId: 'telegram-web',
        dcId: 1,
        addedAt: 1000,
      },
      {
        id: 'acc-2',
        telegramId: 1002,
        name: 'Bob',
        username: null,
        phoneNumber: '919876543210',
        presetId: 'telegram-desktop',
        dcId: 5,
        addedAt: 2000,
      },
    ]

    saveAccounts(accounts)
    saveActiveAccountId('acc-2')

    expect(loadAccounts()).toHaveLength(2)
    expect(loadAccounts()[1].phoneNumber).toBe('919876543210')
    expect(loadActiveAccountId()).toBe('acc-2')
  })

  it('ignores malformed entries safely', () => {
    localStorage.setItem(
      'chikatg:accounts',
      JSON.stringify([{ bad: true }, { id: 'ok', telegramId: 5, name: 'Valid', presetId: 'telegram-web' }]),
    )
    const loaded = loadAccounts()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe('ok')
  })
})
