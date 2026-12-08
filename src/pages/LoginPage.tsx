import type { SentCode, TelegramClient, User } from '@mtcute/web'
import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { OtpStep } from '../components/login/OtpStep'
import { PasswordStep } from '../components/login/PasswordStep'
import { PhoneLoginStep } from '../components/login/PhoneLoginStep'
import { PresetSelector } from '../components/login/PresetSelector'
import { QrLoginStep } from '../components/login/QrLoginStep'
import { DashRing } from '../components/loading-ui/DashRing'
import { Avatar } from '../components/ui/Avatar'
import { useAccounts } from '../context/AccountContext'
import {
  getDefaultPresetId,
  type CredentialPresetId,
  type CustomApiConfig,
} from '../lib/api-presets'
import { friendlyTelegramError } from '../lib/utils'
import {
  createAccountId,
  createTelegramClient,
  disposeClient,
  loadAvatarObjectUrl,
} from '../telegram/client-manager'

type LoginStep = 'qr' | 'phone' | 'otp' | 'password' | 'done'

function getSafeRedirect(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return '/delete-all-in-group'
  }
  return rawNext
}

export function LoginPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { activeAccount, registerLoggedInAccount } = useAccounts()

  const nextPath = useMemo(
    () => getSafeRedirect(searchParams.get('next')),
    [searchParams],
  )
  const isAddingAccount = searchParams.get('add') === '1' || Boolean(activeAccount)

  const [presetId, setPresetId] = useState<CredentialPresetId>(() => getDefaultPresetId())
  const [customApi, setCustomApi] = useState<CustomApiConfig>({
    apiId: '',
    apiHash: '',
  })

  const [step, setStep] = useState<LoginStep>('qr')
  const [phone, setPhone] = useState('')
  const [sentCode, setSentCode] = useState<SentCode | null>(null)
  const [doneUser, setDoneUser] = useState<{ name: string; avatarUrl: string | null } | null>(null)

  const [clientState, setClientState] = useState<{
    accountId: string
    client: TelegramClient
  } | null>(null)
  const [initError, setInitError] = useState<string | null>(null)

  const committedAccountIdRef = useRef<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const accountId = createAccountId()
    committedAccountIdRef.current = null
    setInitError(null)
    setClientState(null)

    let client: TelegramClient
    try {
      client = createTelegramClient(accountId, presetId, customApi)
    } catch (err) {
      setInitError(friendlyTelegramError(err))
      return
    }

    void (async () => {
      try {
        await client.connect()
        if (cancelled) {
          await client.destroy().catch(() => {})
          await disposeClient(accountId, true)
          return
        }
        setClientState({ accountId, client })
      } catch (err) {
        await client.destroy().catch(() => {})
        await disposeClient(accountId, true)
        if (!cancelled) {
          setInitError(friendlyTelegramError(err))
        }
      }
    })()

    return () => {
      cancelled = true
      if (committedAccountIdRef.current !== accountId) {
        void client.destroy().catch(() => {}).finally(() => {
          void disposeClient(accountId, true)
        })
      }
    }
  }, [presetId, customApi])

  const handleAuthSuccess = useCallback(
    async (user: User) => {
      if (!clientState) return
      const { accountId, client } = clientState
      committedAccountIdRef.current = accountId

      let dcId = 2
      try {
        dcId = await client.getPrimaryDcId()
      } catch {
        dcId = 2
      }

      let avatarUrl: string | null = null
      if (user.photo) {
        avatarUrl = await loadAvatarObjectUrl(
          accountId,
          'self',
          client,
          user.photo.big ?? user.photo.small,
        )
      }

      setDoneUser({ name: user.displayName, avatarUrl })
      setStep('done')

      await registerLoggedInAccount(
        {
          id: accountId,
          telegramId: user.id,
          name: user.displayName,
          username: user.username,
          phoneNumber: user.phoneNumber ?? null,
          presetId,
          customApi: presetId === 'custom' ? customApi : undefined,
          dcId,
          addedAt: Date.now(),
        },
        client,
      )

      window.setTimeout(() => {
        navigate(nextPath, { replace: true })
      }, 1100)
    },
    [clientState, customApi, navigate, nextPath, presetId, registerLoggedInAccount],
  )

  const handlePresetApply = (nextPreset: CredentialPresetId, nextCustom: CustomApiConfig) => {
    setPresetId(nextPreset)
    setCustomApi(nextCustom)
    setStep('qr')
    setPhone('')
    setSentCode(null)
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4.5rem)] max-w-md flex-col items-center justify-center gap-4 px-4 py-10">
      {isAddingAccount && (
        <div className="w-full">
          <Link
            to={nextPath}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-100"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to {nextPath === '/delete-all-in-group' ? 'Delete in Group' : 'home'}</span>
          </Link>
        </div>
      )}

      <div className="w-full rounded-3xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl sm:p-8">
        {initError ? (
          <div className="space-y-4 text-center">
            <h1 className="font-heading text-2xl text-zinc-50">Could not connect</h1>
            <p className="text-sm text-red-400">{initError}</p>
            <button
              type="button"
              onClick={() => handlePresetApply('telegram-web', customApi)}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Reset to Telegram Web preset
            </button>
          </div>
        ) : !clientState ? (
          <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <DashRing className="size-10 text-blue-500" />
            <p className="text-sm text-zinc-400">Connecting securely to Telegram...</p>
          </div>
        ) : step === 'qr' ? (
          <QrLoginStep
            client={clientState.client}
            onSuccess={(user) => void handleAuthSuccess(user)}
            onNeedPassword={() => setStep('password')}
            onSwitchToPhone={() => setStep('phone')}
          />
        ) : step === 'phone' ? (
          <PhoneLoginStep
            client={clientState.client}
            initialPhone={phone}
            onCodeSent={(normalizedPhone, code) => {
              setPhone(normalizedPhone)
              setSentCode(code)
              setStep('otp')
            }}
            onAlreadyLoggedIn={(user) => void handleAuthSuccess(user)}
            onSwitchToQr={() => setStep('qr')}
          />
        ) : step === 'otp' && sentCode ? (
          <OtpStep
            client={clientState.client}
            phone={phone}
            sentCode={sentCode}
            onCodeUpdated={(next) => setSentCode(next)}
            onSuccess={(user) => void handleAuthSuccess(user)}
            onNeedPassword={() => setStep('password')}
            onChangePhone={() => setStep('phone')}
          />
        ) : step === 'password' ? (
          <PasswordStep
            client={clientState.client}
            onSuccess={(user) => void handleAuthSuccess(user)}
          />
        ) : (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <Avatar
              name={doneUser?.name ?? 'User'}
              src={doneUser?.avatarUrl}
              size="lg"
              className="size-20 text-xl"
            />
            <div>
              <h1 className="font-heading text-2xl text-zinc-50">
                Welcome, {doneUser?.name}!
              </h1>
              <p className="mt-1 text-sm text-zinc-400">Opening your workspace...</p>
            </div>
          </div>
        )}
      </div>

      {step !== 'done' && (
        <PresetSelector
          presetId={presetId}
          customApi={customApi}
          onApply={handlePresetApply}
          disabled={step === 'otp' || step === 'password'}
        />
      )}
    </div>
  )
}
