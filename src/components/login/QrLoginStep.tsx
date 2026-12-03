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
      blackColor: '#09090b',
    })
  }, [qrUrl])

  return (
    <div className="flex flex-col items-center text-center">
      <h1 className="font-heading text-2xl text-zinc-50 sm:text-3xl">
        Log in with QR code
      </h1>
      <p className="mt-1.5 text-sm text-zinc-400">
        Fastest way to connect — no verification code needed.
      </p>

      <div className="mt-6 flex size-48 items-center justify-center rounded-2xl bg-white p-3 shadow-lg ring-1 ring-zinc-700">
        {scanning ? (
          <div className="flex flex-col items-center gap-2 text-zinc-950">
            <DashRing className="size-10 text-blue-600" />
            <span className="text-xs font-medium">Finishing sign-in...</span>
          </div>
        ) : qrSvg ? (
          <div
            className="size-full [&>svg]:size-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
        ) : error ? (
          <div className="flex flex-col items-center gap-2 px-2 text-zinc-950">
            <p className="text-xs text-red-600">{error}</p>
            <button
              type="button"
              onClick={() => setAttempt((prev) => prev + 1)}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              Retry QR
            </button>
          </div>
        ) : (
          <DashRing className="size-10 text-blue-600" />
        )}
      </div>

      <ol className="mt-6 w-full space-y-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-left text-sm text-zinc-300">
        <li className="flex gap-2.5">
          <span className="font-semibold text-blue-400">1.</span>
          <span>Open Telegram on your phone</span>
        </li>
        <li className="flex gap-2.5">
          <span className="font-semibold text-blue-400">2.</span>
          <span>
            Go to <strong className="text-zinc-50">Settings &gt; Devices &gt; Link Desktop Device</strong>
          </span>
        </li>
        <li className="flex gap-2.5">
          <span className="font-semibold text-blue-400">3.</span>
          <span>Point your camera at this QR code to confirm</span>
        </li>
      </ol>

      <button
        type="button"
        disabled={scanning}
        onClick={onSwitchToPhone}
        className="mt-5 inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:opacity-50"
      >
        <Smartphone className="size-4 text-blue-400" />
        <span>Log in with phone number instead</span>
      </button>
    </div>
  )
}
