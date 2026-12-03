import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'

const MIN_CHECK_INTERVAL_MS = 30_000

export interface PwaUpdaterState {
  updateAvailable: boolean
  isApplying: boolean
  applyUpdate: () => Promise<void>
  dismiss: () => void
}

export function usePwaUpdater(options: { isBusy: boolean }): PwaUpdaterState {
  const { isBusy } = options
  const location = useLocation()
  const [swUpdateReady, setSwUpdateReady] = useState(false)
  const [versionMismatch, setVersionMismatch] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [isApplying, setIsApplying] = useState(false)

  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)
  const lastCheckAtRef = useRef(0)

  const checkRemoteVersion = useCallback(async () => {
    const now = Date.now()
    if (now - lastCheckAtRef.current < MIN_CHECK_INTERVAL_MS) return
    lastCheckAtRef.current = now

    try {
      const response = await fetch(`/version.json?t=${now}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      })
      if (!response.ok) return
      const data = (await response.json()) as { version?: string }
      if (data.version && data.version !== __APP_VERSION__) {
        setVersionMismatch(true)
        setDismissed(false)
      }
    } catch {
      // Offline or unreachable — stay gracefully on local cache
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setSwUpdateReady(true)
        setDismissed(false)
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return
        const interval = window.setInterval(() => {
          void registration.update()
        }, 5 * 60 * 1000)
        return () => window.clearInterval(interval)
      },
    })

    updateSwRef.current = updateSW
  }, [])

  useEffect(() => {
    void checkRemoteVersion()
  }, [location.pathname, checkRemoteVersion])

  useEffect(() => {
    const onFocus = () => {
      void checkRemoteVersion()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkRemoteVersion()
      }
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [checkRemoteVersion])

  const applyUpdate = useCallback(async () => {
    if (isBusy || isApplying) return
    setIsApplying(true)
    try {
      if (swUpdateReady && updateSwRef.current) {
        await updateSwRef.current(true)
      }
      window.location.reload()
    } catch {
      window.location.reload()
    }
  }, [isBusy, isApplying, swUpdateReady])

  const dismiss = useCallback(() => {
    setDismissed(true)
  }, [])

  return {
    updateAvailable: (swUpdateReady || versionMismatch) && !dismissed,
    isApplying,
    applyUpdate,
    dismiss,
  }
}
