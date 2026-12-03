import type { SentCode, TelegramClient, User } from '@mtcute/web'
import { MessageSquareMore } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  friendlyTelegramError,
  isSessionPasswordNeededError,
} from '../../lib/utils'
import { DashRing } from '../loading-ui/DashRing'

interface OtpStepProps {
  client: TelegramClient
  phone: string
  sentCode: SentCode
  onCodeUpdated: (nextCode: SentCode) => void
  onSuccess: (user: User) => void
  onNeedPassword: () => void
  onChangePhone: () => void
}

function getDeliveryDescription(code: SentCode): string {
  switch (code.type) {
    case 'app':
      return 'We sent a one-time code to your Telegram app.'
    case 'sms':
    case 'sms_word':
    case 'sms_phrase':
      return 'We sent a one-time code via SMS to your phone.'
    case 'fragment':
      return 'We sent a one-time code to your Fragment anonymous number.'
    case 'call':
      return 'Telegram is calling you with your one-time code.'
    case 'flash_call':
    case 'missed_call':
      return `Enter the last ${code.length} digits of the incoming phone number.`
    case 'email':
      return 'We sent a one-time code to your recovery email.'
    case 'email_required':
      return 'Telegram requires email verification setup inside the official app first.'
    default:
      return 'Enter the verification code Telegram just sent you.'
  }
}

export function OtpStep({
  client,
  phone,
  sentCode,
  onCodeUpdated,
  onSuccess,
  onNeedPassword,
  onChangePhone,
}: OtpStepProps) {
  const isWordCode = sentCode.type === 'sms_word' || sentCode.type === 'sms_phrase'
  const slotLength = sentCode.length > 0 ? sentCode.length : 5

  const [digits, setDigits] = useState<string[]>(() => Array(slotLength).fill(''))
  const [wordCode, setWordCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [countdown, setCountdown] = useState(sentCode.timeout)

  const inputsRef = useRef<Array<HTMLInputElement | null>>([])

  useEffect(() => {
    setDigits(Array(slotLength).fill(''))
    setWordCode('')
    setCountdown(sentCode.timeout)
    setError(null)
  }, [sentCode, slotLength])

  useEffect(() => {
    if (countdown <= 0) return
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(id)
  }, [countdown])

  const submitCode = useCallback(
    async (codeStr: string) => {
      if (!codeStr || loading) return
      setError(null)
      setLoading(true)
      try {
        const user = await client.signIn({
          phone,
          phoneCodeHash: sentCode.phoneCodeHash,
          phoneCode: codeStr,
        })
        onSuccess(user)
      } catch (err) {
        if (isSessionPasswordNeededError(err)) {
          onNeedPassword()
          return
        }
        setError(friendlyTelegramError(err))
      } finally {
        setLoading(false)
      }
    },
    [client, loading, onNeedPassword, onSuccess, phone, sentCode.phoneCodeHash],
  )

  const handleDigitChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '')
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev]
        next[index] = ''
        return next
      })
      return
    }

    // Handle pasted multi-digit OTP cleanly
    if (clean.length > 1) {
      const next = Array(slotLength).fill('')
      for (let i = 0; i < Math.min(clean.length, slotLength); i++) {
        next[i] = clean[i]
      }
      setDigits(next)
      const joined = next.join('')
      if (joined.length === slotLength) {
        void submitCode(joined)
      } else {
        inputsRef.current[Math.min(clean.length, slotLength - 1)]?.focus()
      }
      return
    }

    const next = [...digits]
    next[index] = clean
    setDigits(next)

    if (index < slotLength - 1) {
      inputsRef.current[index + 1]?.focus()
    }

    const joined = next.join('')
    if (joined.length === slotLength && next.every(Boolean)) {
      void submitCode(joined)
    }
  }

  const handleResend = async () => {
    if (countdown > 0 || loading) return
    setError(null)
    setLoading(true)
    try {
      const next = await client.resendCode({
        phone,
        phoneCodeHash: sentCode.phoneCodeHash,
      })
      onCodeUpdated(next)
    } catch (err) {
      setError(friendlyTelegramError(err))
    } finally {
      setLoading(false)
    }
  }

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault()
    void submitCode(isWordCode ? wordCode.trim() : digits.join(''))
  }

  return (
    <form onSubmit={handleFormSubmit} className="flex flex-col items-center text-center">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary-100 text-accent-500">
        <MessageSquareMore className="size-6" />
      </div>
      <h1 className="font-heading text-2xl text-text-950">{phone}</h1>
      <button
        type="button"
        onClick={onChangePhone}
        className="mt-1 text-xs font-medium text-text-600 underline-offset-2 hover:text-text-950 hover:underline"
      >
        Wrong number?
      </button>

      <p className="mt-4 text-sm text-text-700">{getDeliveryDescription(sentCode)}</p>

      {isWordCode ? (
        <div className="mt-5 flex w-full gap-2">
          <input
            type="text"
            autoFocus
            disabled={loading}
            placeholder={sentCode.beginning ? `${sentCode.beginning}...` : 'Enter code'}
            value={wordCode}
            onChange={(e) => setWordCode(e.target.value)}
            className="flex-1 rounded-xl border border-primary-300/30 bg-background-50 px-3.5 py-2.5 text-base text-text-950 focus:border-accent-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !wordCode.trim()}
            className="rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-[#f5f0f0] hover:bg-accent-600 disabled:opacity-50"
          >
            {loading ? <DashRing className="size-5" /> : 'Verify'}
          </button>
        </div>
      ) : (
        <div className="mt-5 flex items-center justify-center gap-2">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                inputsRef.current[index] = el
              }}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus={index === 0}
              disabled={loading}
              value={digit}
              aria-label={`Code digit ${index + 1}`}
              onChange={(e) => handleDigitChange(index, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !digits[index] && index > 0) {
                  inputsRef.current[index - 1]?.focus()
                }
              }}
              className="size-11 rounded-xl border border-primary-300/35 bg-background-50 text-center text-lg font-bold tabular-nums text-text-950 transition focus:border-accent-500 focus:outline-none sm:size-12"
            />
          ))}
        </div>
      )}

      {loading && (
        <div className="mt-4 flex items-center gap-2 text-xs text-text-700">
          <DashRing className="size-4 text-accent-500" />
          <span>Checking code...</span>
        </div>
      )}

      {error && <p className="mt-3 text-sm font-medium text-accent-500">{error}</p>}

      <button
        type="button"
        disabled={loading || countdown > 0 || sentCode.nextType === 'none'}
        onClick={() => void handleResend()}
        className="mt-5 rounded-xl border border-primary-300/25 bg-background-50 px-4 py-2 text-xs font-medium text-text-800 transition hover:bg-background-200/50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {sentCode.nextType === 'call' ? 'Call me' : 'Resend code'}
        {countdown > 0 ? ` (${countdown}s)` : ''}
      </button>
    </form>
  )
}
