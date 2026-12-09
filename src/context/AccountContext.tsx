import type { TelegramClient } from '@mtcute/web'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  loadAccounts,
  loadActiveAccountId,
  saveAccounts,
  saveActiveAccountId,
} from '../telegram/account-store'
import {
  disposeClient,
  getOrConnectClient,
  loadAvatarObjectUrl,
  readCachedAvatarUrl,
  registerLiveClient,
  signOutAndRemoveClient,
} from '../telegram/client-manager'
import {
  clearTelegramGroupBackup,
  preserveGroupsForTelegramUser,
  restoreGroupsForTelegramUser,
} from '../telegram/group-cache'
import type { ConnectedAccount } from '../telegram/types'

interface AccountContextValue {
  accounts: ConnectedAccount[]
  activeAccount: ConnectedAccount | null
  avatarUrls: Record<string, string>
  isPurging: boolean
  setIsPurging: (busy: boolean) => void
  authAlert: string | null
  clearAuthAlert: () => void
  switchAccount: (accountId: string) => void
  registerLoggedInAccount: (account: ConnectedAccount, liveClient?: TelegramClient) => Promise<ConnectedAccount>
  signOutAccount: (accountId: string) => Promise<void>
  getActiveClient: () => Promise<TelegramClient>
}

const AccountContext = createContext<AccountContextValue | null>(null)

export function AccountProvider({ children }: { children: ReactNode }) {
  const [accounts, setAccounts] = useState<ConnectedAccount[]>(() => loadAccounts())
  const [activeAccountId, setActiveAccountId] = useState<string | null>(() => {
    const initialAccounts = loadAccounts()
    const savedId = loadActiveAccountId()
    if (savedId && initialAccounts.some((acc) => acc.id === savedId)) {
      return savedId
    }
    return initialAccounts[0]?.id ?? null
  })
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({})
  const [isPurging, setIsPurging] = useState(false)
  const [authAlert, setAuthAlert] = useState<string | null>(null)

  const loadedAvatarsRef = useRef<Set<string>>(new Set())
  const accountsRef = useRef<ConnectedAccount[]>(accounts)
  accountsRef.current = accounts

  const activeAccount = useMemo(
    () => accounts.find((acc) => acc.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  )

  useEffect(() => {
    saveAccounts(accounts)
  }, [accounts])

  useEffect(() => {
    saveActiveAccountId(activeAccount?.id ?? null)
  }, [activeAccount])

  // Protect in-progress Purge Runs from accidental browser refresh/close
  useEffect(() => {
    if (!isPurging) return

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [isPurging])

  const handleUnauthorized = useCallback((failedAccountId: string) => {
    const target = accountsRef.current.find((a) => a.id === failedAccountId)
    if (target) {
      preserveGroupsForTelegramUser(failedAccountId, target.telegramId)
    }

    setAccounts((prev) => {
      const existing = prev.find((a) => a.id === failedAccountId)
      const remaining = prev.filter((a) => a.id !== failedAccountId)
      if (existing) {
        setAuthAlert(
          `Your Telegram session for ${existing.name} was signed out or expired. Please log in again.`,
        )
      }
      setActiveAccountId((curr) => (curr === failedAccountId ? remaining[0]?.id ?? null : curr))
      return remaining
    })
    void disposeClient(failedAccountId, true)
  }, [])

  const hydrateAccountProfile = useCallback(
    async (account: ConnectedAccount, providedClient?: TelegramClient) => {
      if (loadedAvatarsRef.current.has(account.id)) return
      loadedAvatarsRef.current.add(account.id)

      try {
        const client = providedClient ?? (await getOrConnectClient(account, handleUnauthorized))
        const me = await client.getMe()

        setAccounts((prev) =>
          prev.map((item) =>
            item.id === account.id
              ? {
                  ...item,
                  name: me.displayName || item.name,
                  username: me.username,
                  phoneNumber: me.phoneNumber ?? item.phoneNumber,
                }
              : item,
          ),
        )

        if (me.photo) {
          const url = await loadAvatarObjectUrl(
            account.id,
            'self',
            client,
            me.photo.big ?? me.photo.small,
          )
          if (url) {
            setAvatarUrls((prev) => ({ ...prev, [account.id]: url }))
          }
        }
      } catch {
        loadedAvatarsRef.current.delete(account.id)
      }
    },
    [handleUnauthorized],
  )

  useEffect(() => {
    if (accounts.length === 0) return
    let cancelled = false
    void (async () => {
      const entries = await Promise.all(
        accounts.map(async (acc) => [acc.id, await readCachedAvatarUrl(acc.id, 'self')] as const),
      )
      if (cancelled) return
      setAvatarUrls((prev) => {
        let changed = false
        const next = { ...prev }
        for (const [id, url] of entries) {
          if (url && !next[id]) {
            next[id] = url
            changed = true
          }
        }
        return changed ? next : prev
      })
    })()
    return () => {
      cancelled = true
    }
  }, [accounts])

  useEffect(() => {
    if (activeAccount) {
      void hydrateAccountProfile(activeAccount)
    }
  }, [activeAccount, hydrateAccountProfile])

  const switchAccount = useCallback(
    (accountId: string) => {
      if (isPurging) return
      if (accounts.some((acc) => acc.id === accountId)) {
        setActiveAccountId(accountId)
        setAuthAlert(null)
      }
    },
    [accounts, isPurging],
  )

  const registerLoggedInAccount = useCallback(
    async (account: ConnectedAccount, liveClient?: TelegramClient) => {
      // Preserve cached groups from any previous/expired session of the same Telegram user
      const duplicates = accountsRef.current.filter(
        (existing) => existing.telegramId === account.telegramId && existing.id !== account.id,
      )
      restoreGroupsForTelegramUser(
        account.id,
        account.telegramId,
        duplicates.map((dup) => dup.id),
      )

      // Replace duplicate Telegram account cleanly so switching doesn't show duplicates
      for (const dup of duplicates) {
        await disposeClient(dup.id, true)
      }

      if (liveClient) {
        registerLiveClient(account.id, liveClient)
      }

      setAccounts((prev) => {
        const filtered = prev.filter(
          (item) => item.telegramId !== account.telegramId && item.id !== account.id,
        )
        return [...filtered, account]
      })
      setActiveAccountId(account.id)
      setAuthAlert(null)
      void hydrateAccountProfile(account, liveClient)
      return account
    },
    [accounts, hydrateAccountProfile],
  )

  const signOutAccount = useCallback(
    async (accountId: string) => {
      if (isPurging) return
      const target = accounts.find((acc) => acc.id === accountId)
      if (!target) return

      const remaining = accounts.filter((acc) => acc.id !== accountId)
      setAccounts(remaining)
      setActiveAccountId((curr) => (curr === accountId ? remaining[0]?.id ?? null : curr))
      setAvatarUrls((prev) => {
        const next = { ...prev }
        delete next[accountId]
        return next
      })
      loadedAvatarsRef.current.delete(accountId)

      clearTelegramGroupBackup(target.telegramId)
      await signOutAndRemoveClient(target)
    },
    [accounts, isPurging],
  )

  const getActiveClient = useCallback(async () => {
    if (!activeAccount) {
      throw new Error('No Telegram account is currently connected.')
    }
    return getOrConnectClient(activeAccount, handleUnauthorized)
  }, [activeAccount, handleUnauthorized])

  const clearAuthAlert = useCallback(() => {
    setAuthAlert(null)
  }, [])

  return (
    <AccountContext.Provider
      value={{
        accounts,
        activeAccount,
        avatarUrls,
        isPurging,
        setIsPurging,
        authAlert,
        clearAuthAlert,
        switchAccount,
        registerLoggedInAccount,
        signOutAccount,
        getActiveClient,
      }}
    >
      {children}
    </AccountContext.Provider>
  )
}

export function useAccounts(): AccountContextValue {
  const ctx = useContext(AccountContext)
  if (!ctx) {
    throw new Error('useAccounts must be used inside AccountProvider')
  }
  return ctx
}
