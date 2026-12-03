import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  LogOut,
  Plus,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAccounts } from '../../context/AccountContext'
import { cn, formatPhoneNumber } from '../../lib/utils'
import { DashRing } from '../loading-ui/DashRing'
import { Avatar } from '../ui/Avatar'

export function AccountSwitcher() {
  const {
    accounts,
    activeAccount,
    avatarUrls,
    isPurging,
    switchAccount,
    signOutAccount,
  } = useAccounts()

  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [showPhones, setShowPhones] = useState(false)
  const [signingOutId, setSigningOutId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (!activeAccount) {
    return (
      <Link
        to="/login"
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-accent-500 px-3 py-1.5 text-xs font-semibold text-[#f5f0f0] shadow-sm transition hover:bg-accent-600 sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm"
      >
        <LogIn className="size-3.5 sm:size-4" />
        <span>Log in</span>
      </Link>
    )
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex max-w-[140px] min-w-0 items-center gap-2 rounded-full border border-primary-300/25 bg-background-100 py-1 pl-1 pr-2.5 text-xs font-medium text-text-950 transition hover:border-primary-300/50 hover:bg-background-200/70 sm:max-w-[220px] sm:gap-2.5 sm:py-1.5 sm:pl-1.5 sm:pr-3 sm:text-sm"
      >
        <Avatar
          name={activeAccount.name}
          src={avatarUrls[activeAccount.id]}
          size="sm"
        />
        <span className="truncate">{activeAccount.name}</span>
        <ChevronDown
          className={cn(
            'size-3.5 shrink-0 text-text-600 transition-transform sm:size-4',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-primary-300/25 bg-background-100 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-primary-300/20 px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-text-600">
              Accounts ({accounts.length})
            </span>
            <button
              type="button"
              onClick={() => setShowPhones((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary-300/25 bg-background-50 px-2.5 py-1 text-xs font-medium text-text-800 transition hover:bg-background-200/70"
            >
              {showPhones ? (
                <>
                  <EyeOff className="size-3.5" />
                  <span>Hide numbers</span>
                </>
              ) : (
                <>
                  <Eye className="size-3.5" />
                  <span>Show numbers</span>
                </>
              )}
            </button>
          </div>

          {isPurging && (
            <div className="flex items-center gap-2 border-b border-primary-300/20 bg-accent-100/60 px-4 py-2.5 text-xs text-text-900">
              <Lock className="size-3.5 shrink-0 text-accent-500" />
              <span>Finish or stop your active cleanup before switching accounts.</span>
            </div>
          )}

          <div className="max-h-72 divide-y divide-primary-300/15 overflow-y-auto">
            {accounts.map((account) => {
              const isActive = account.id === activeAccount.id
              const isLoggingOut = signingOutId === account.id

              return (
                <div
                  key={account.id}
                  className={cn(
                    'flex items-center gap-3 px-3.5 py-2.5 transition',
                    isActive ? 'bg-primary-100/60' : 'hover:bg-background-200/40',
                  )}
                >
                  <button
                    type="button"
                    disabled={isPurging || isLoggingOut}
                    onClick={() => {
                      switchAccount(account.id)
                      setOpen(false)
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Avatar
                      name={account.name}
                      src={avatarUrls[account.id]}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-text-950">
                          {account.name}
                        </p>
                        {isActive && (
                          <Check className="size-3.5 shrink-0 text-emerald-500" />
                        )}
                      </div>
                      {account.username && (
                        <p className="truncate text-xs text-text-600">
                          @{account.username}
                        </p>
                      )}
                      {showPhones && (
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-text-800">
                          {formatPhoneNumber(account.phoneNumber)}
                        </p>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isPurging || isLoggingOut}
                    title={`Sign out ${account.name}`}
                    aria-label={`Sign out ${account.name}`}
                    onClick={async () => {
                      setSigningOutId(account.id)
                      try {
                        await signOutAccount(account.id)
                      } finally {
                        setSigningOutId(null)
                      }
                    }}
                    className="rounded-lg p-2 text-text-600 transition hover:bg-accent-500/15 hover:text-accent-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isLoggingOut ? (
                      <DashRing className="size-4 text-accent-500" />
                    ) : (
                      <LogOut className="size-4" />
                    )}
                  </button>
                </div>
              )
            })}
          </div>

          <div className="border-t border-primary-300/20 p-2.5">
            <button
              type="button"
              disabled={isPurging}
              onClick={() => {
                setOpen(false)
                navigate('/login?add=1')
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary-300/30 bg-background-50 px-3 py-2 text-sm font-semibold text-text-950 transition hover:bg-background-200/70 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="size-4" />
              <span>Add account</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
