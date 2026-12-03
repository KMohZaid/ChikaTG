import type { TelegramClient, tl, User } from '@mtcute/web'
import { ChevronRight, Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { friendlyTelegramError } from '../../lib/utils'
import { DashRing } from '../loading-ui/DashRing'

interface PasswordStepProps {
  client: TelegramClient
  onSuccess: (user: User) => void
}

export function PasswordStep({ client, onSuccess }: PasswordStepProps) {
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [passwordObj, setPasswordObj] = useState<tl.account.RawPassword | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const res = await client.call({ _: 'account.getPassword' })
        if (active && res._ === 'account.password') {
          setPasswordObj(res)
        }
      } catch {
        // Optional hint lookup; checkPassword still fetches password state if needed
      }
    })()

    return () => {
      active = false
    }
  }, [client])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) {
      setError('Enter your Two-Step Verification password.')
      return
    }
    setError(null)
    setLoading(true)

    try {
      const user = await client.checkPassword(
        passwordObj ? { password, passwordObj } : { password },
      )
      onSuccess(user)
    } catch (err) {
      setError(friendlyTelegramError(err))
    } finally {
      setLoading(false)
    }
  }

  const hint = passwordObj?.hint?.trim()

  return (
    <form onSubmit={handleSubmit} className="flex flex-col items-center text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary-100 text-accent-500">
        <LockKeyhole className="size-6" />
      </div>
      <h1 className="font-heading text-2xl text-text-950">Two-Step Verification</h1>
      <p className="mt-1.5 text-sm text-text-700">
        Your Telegram account has an extra cloud password enabled.
      </p>

      {hint && (
        <div className="mt-4 w-full rounded-xl border border-primary-300/25 bg-background-50 px-3.5 py-2.5 text-left text-xs text-text-800">
          <span className="font-semibold text-text-950">Password hint:</span>{' '}
          <span className="break-words">{hint}</span>
        </div>
      )}

      <div className="mt-5 flex w-full gap-2">
        <div className="relative flex-1">
          <input
            type={showPassword ? 'text' : 'password'}
            autoFocus
            autoComplete="current-password"
            disabled={loading}
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-primary-300/30 bg-background-50 py-2.5 pl-3.5 pr-10 text-base text-text-950 placeholder:text-text-500 focus:border-accent-500 focus:outline-none"
          />
          <button
            type="button"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-600 hover:text-text-950"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>

        <button
          type="submit"
          disabled={loading || !password}
          aria-label="Verify password"
          className="inline-flex items-center justify-center rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-[#f5f0f0] transition hover:bg-accent-600 disabled:opacity-50"
        >
          {loading ? <DashRing className="size-5" /> : <ChevronRight className="size-5" />}
        </button>
      </div>

      {error && <p className="mt-3 text-sm font-medium text-accent-500">{error}</p>}
    </form>
  )
}
