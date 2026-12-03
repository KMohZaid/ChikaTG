import type { TelegramClient, User } from '@mtcute/web'
import { Smartphone } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { renderSVG } from 'uqr'
import { friendlyTelegramError, isSessionPasswordNeededError } from '../../lib/utils'
import { DashRing } from '../loading-ui/DashRing'

interface QrLoginStepProps {
  client: TelegramClient
  onSuccess: (user: User) => void
  onNeedPassword: () => void
  onSwitchToPhone: () => void
}

export function QrLoginStep({
  client,
  onSuccess,
  onNeedPassword,
  onSwitchToPhone,
}: QrLoginStepProps) {
  const [qrUrl, setQrUrl] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    setScanning(false)
    setQrUrl(null)

    void (async () => {
      try {
        const user = await client.signInQr({
          abortSignal: controller.signal,
          onUrlUpdated: (url) => {
            if (!controller.signal.aborted) {
              setScanning(false)
              setQrUrl(url)
            }
          },
          onQrScanned: () => {
            if (!controller.signal.aborted) {
              setScanning(true)
            }
          },
        })
        if (!controller.signal.aborted) {
          onSuccess(user)
        }
      } catch (err) {
        if (controller.signal.aborted) return
        if (isSessionPasswordNeededError(err)) {
          onNeedPassword()
          return
        }
        setError(friendlyTelegramError(err))
      }
    })()

    return () => {
      controller.abort()
    }
  }, [client, attempt, onNeedPassword, onSuccess])

  const qrSvg = useMemo(() => {
    if (!qrUrl) return null
    return renderSVG(qrUrl, {
      ecc: 'L',
      border: 2,
      pixelSize: 10,
      whiteColor: '#ffffff',
      blackColor: '#140c0c',
    })
  }, [qrUrl])

  return (
    <div className="flex flex-col items-center text-center">
      <h1 className="font-heading text-2xl text-text-950 sm:text-3xl">
        Log in with QR code
      </h1>
      <p className="mt-1.5 text-sm text-text-700">
        Fastest way to connect — no verification code needed.
      </p>

      <div className="mt-6 flex size-48 items-center justify-center rounded-2xl bg-white p-3 shadow-lg ring-1 ring-primary-300/30">
        {scanning ? (
          <div className="flex flex-col items-center gap-2 text-[#140c0c]">
            <DashRing className="size-10 text-[#c45c57]" />
            <span className="text-xs font-medium">Finishing sign-in...</span>
          </div>
        ) : qrSvg ? (
          <div
            className="size-full [&>svg]:size-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
        ) : error ? (
          <div className="flex flex-col items-center gap-2 px-2 text-[#140c0c]">
            <p className="text-xs text-[#973a35]">{error}</p>
            <button
              type="button"
              onClick={() => setAttempt((prev) => prev + 1)}
              className="rounded-lg bg-[#bd4842] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#973a35]"
            >
              Retry QR
            </button>
          </div>
        ) : (
          <DashRing className="size-10 text-[#c45c57]" />
        )}
      </div>

      <ol className="mt-6 w-full space-y-2 rounded-2xl border border-primary-300/20 bg-background-50/70 p-4 text-left text-sm text-text-800">
        <li className="flex gap-2.5">
          <span className="font-semibold text-accent-500">1.</span>
          <span>Open Telegram on your phone</span>
        </li>
        <li className="flex gap-2.5">
          <span className="font-semibold text-accent-500">2.</span>
          <span>
            Go to <strong className="text-text-950">Settings &gt; Devices &gt; Link Desktop Device</strong>
          </span>
        </li>
        <li className="flex gap-2.5">
          <span className="font-semibold text-accent-500">3.</span>
          <span>Point your camera at this QR code to confirm</span>
        </li>
      </ol>

      <button
        type="button"
        disabled={scanning}
        onClick={onSwitchToPhone}
        className="mt-5 inline-flex items-center gap-2 rounded-xl border border-primary-300/30 bg-background-50 px-4 py-2 text-sm font-medium text-text-900 transition hover:border-primary-300/60 hover:bg-background-200/50 disabled:opacity-50"
      >
        <Smartphone className="size-4 text-primary-500" />
        <span>Log in with phone number instead</span>
      </button>
    </div>
  )
}
