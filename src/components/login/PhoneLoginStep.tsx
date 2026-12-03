import { SentCode, type TelegramClient, type tl, type User } from '@mtcute/web'
import { ChevronRight, QrCode } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { friendlyTelegramError } from '../../lib/utils'
import { DashRing } from '../loading-ui/DashRing'

interface PhoneLoginStepProps {
  client: TelegramClient
  initialPhone?: string
  onCodeSent: (phone: string, sentCode: SentCode) => void
  onAlreadyLoggedIn: (user: User) => void
  onSwitchToQr: () => void
}

interface CountryOption {
  iso2: string
  name: string
  code: string
}

export function PhoneLoginStep({
  client,
  initialPhone = '',
  onCodeSent,
  onAlreadyLoggedIn,
  onSwitchToQr,
}: PhoneLoginStepProps) {
  const [countries, setCountries] = useState<CountryOption[]>([])
  const [selectedCode, setSelectedCode] = useState('')
  const [phoneInput, setPhoneInput] = useState(() =>
    initialPhone ? (initialPhone.startsWith('+') ? initialPhone : `+${initialPhone}`) : '+',
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const [countriesRes, nearestDc] = await Promise.all([
          client.call({ _: 'help.getCountriesList', langCode: 'en', hash: 0 }),
          client.call({ _: 'help.getNearestDc' }),
        ])
        if (!active || countriesRes._ !== 'help.countriesList') return

        const options: CountryOption[] = []
        for (const c of countriesRes.countries) {
          if (c.hidden) continue
          const primary = (c as tl.help.RawCountry).countryCodes[0]
          if (!primary) continue
          options.push({
            iso2: c.iso2,
            name: c.defaultName,
            code: primary.countryCode,
          })
        }
        options.sort((a, b) => a.name.localeCompare(b.name))
        setCountries(options)

        if (!initialPhone) {
          const match = options.find((o) => o.iso2 === nearestDc.country.toUpperCase())
          if (match) {
            setSelectedCode(match.code)
            setPhoneInput(`+${match.code} `)
          }
        }
      } catch {
        // Optional helper; manual +<country><number> input still works cleanly
      }
    })()

    return () => {
      active = false
    }
  }, [client, initialPhone])

  const handleCountryChange = (code: string) => {
    setSelectedCode(code)
    setPhoneInput(code ? `+${code} ` : '+')
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const digits = phoneInput.replace(/\D/g, '')
    if (digits.length < 6) {
      setError('Enter your full phone number including country code (for example +1 234 567 8900).')
      return
    }

    setError(null)
    setLoading(true)

    try {
      const normalized = `+${digits}`
      const res = await client.sendCode({ phone: normalized })
      if (res instanceof SentCode) {
        onCodeSent(normalized, res)
      } else {
        onAlreadyLoggedIn(res)
      }
    } catch (err) {
      setError(friendlyTelegramError(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col items-center text-center">
      <h1 className="font-heading text-2xl text-text-950 sm:text-3xl">
        Log in with phone number
      </h1>
      <p className="mt-1.5 text-sm text-text-700">
        Telegram will send a one-time login code to your app or phone.
      </p>

      <div className="mt-6 w-full space-y-3 text-left">
        {countries.length > 0 && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-text-700">Country</span>
            <select
              value={selectedCode}
              disabled={loading}
              onChange={(e) => handleCountryChange(e.target.value)}
              className="w-full rounded-xl border border-primary-300/30 bg-background-50 px-3.5 py-2.5 text-sm text-text-950 focus:border-accent-500 focus:outline-none"
            >
              <option value="">Choose your country (optional)</option>
              {countries.map((country) => (
                <option key={`${country.iso2}-${country.code}`} value={country.code}>
                  {country.name} (+{country.code})
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-text-700">Phone number</span>
          <div className="flex gap-2">
            <input
              type="tel"
              autoFocus
              disabled={loading}
              placeholder="+1 234 567 8900"
              value={phoneInput}
              onChange={(e) => {
                const raw = e.target.value
                const cleaned = raw.replace(/[^\d+\s-]/g, '')
                setPhoneInput(cleaned.startsWith('+') ? cleaned : `+${cleaned.replace(/\+/g, '')}`)
              }}
              className="flex-1 rounded-xl border border-primary-300/30 bg-background-50 px-3.5 py-2.5 text-base tabular-nums text-text-950 placeholder:text-text-500 focus:border-accent-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || phoneInput.replace(/\D/g, '').length < 6}
              aria-label="Send login code"
              className="inline-flex items-center justify-center rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-[#f5f0f0] shadow-sm transition hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <DashRing className="size-5" /> : <ChevronRight className="size-5" />}
            </button>
          </div>
        </label>

        {error && <p className="text-sm font-medium text-accent-500">{error}</p>}
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={onSwitchToQr}
        className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-text-700 transition hover:text-text-950"
      >
        <QrCode className="size-4 text-primary-500" />
        <span>Log in with QR code instead</span>
      </button>
    </form>
  )
}
