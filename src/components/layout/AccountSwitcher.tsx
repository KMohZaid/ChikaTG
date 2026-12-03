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
        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-500 sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm"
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
        className="inline-flex max-w-[140px] min-w-0 items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 py-1 pl-1 pr-2.5 text-xs font-medium text-zinc-100 transition hover:border-zinc-700 hover:bg-zinc-800 sm:max-w-[220px] sm:gap-2.5 sm:py-1.5 sm:pl-1.5 sm:pr-3 sm:text-sm"
      >
        <Avatar
          name={activeAccount.name}
          src={avatarUrls[activeAccount.id]}
          size="sm"
        />
        <span className="truncate">{activeAccount.name}</span>
        <ChevronDown
          className={cn(
            'size-3.5 shrink-0 text-zinc-400 transition-transform sm:size-4',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Accounts ({accounts.length})
            </span>
            <button
              type="button"
              onClick={() => setShowPhones((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100"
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
            <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <Lock className="size-3.5 shrink-0 text-amber-400" />
              <span>Finish or stop your active cleanup before switching accounts.</span>
            </div>
          )}

          <div className="max-h-72 divide-y divide-zinc-800/80 overflow-y-auto">
            {accounts.map((account) => {
              const isActive = account.id === activeAccount.id
              const isLoggingOut = signingOutId === account.id

              return (
                <div
                  key={account.id}
                  className={cn(
                    'flex items-center gap-3 px-3.5 py-2.5 transition',
                    isActive ? 'bg-blue-500/10' : 'hover:bg-zinc-800/60',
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
                        <p className="truncate text-sm font-semibold text-zinc-100">
                          {account.name}
                        </p>
                        {isActive && (
                          <Check className="size-3.5 shrink-0 text-emerald-400" />
                        )}
                      </div>
                      {account.username && (
                        <p className="truncate text-xs text-zinc-400">
                          @{account.username}
                        </p>
                      )}
                      {showPhones && (
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-zinc-300">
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
                    className="rounded-lg p-2 text-zinc-400 transition hover:bg-red-500/15 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isLoggingOut ? (
                      <DashRing className="size-4 text-blue-400" />
                    ) : (
                      <LogOut className="size-4" />
                    )}
                  </button>
                </div>
              )
            })}
          </div>

          <div className="border-t border-zinc-800 p-2.5">
            <button
              type="button"
              disabled={isPurging}
              onClick={() => {
                setOpen(false)
                navigate('/login?add=1')
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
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
