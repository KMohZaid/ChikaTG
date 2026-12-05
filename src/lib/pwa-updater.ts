import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'

const MIN_CHECK_INTERVAL_MS = 30_000
const SKIP_WAITING_FALLBACK_TIMEOUT_MS = 2_500

export interface PwaUpdaterState {
  updateAvailable: boolean
  isApplying: boolean
  applyUpdate: () => Promise<void>
  dismiss: () => void
}

export interface PwaUpdaterDeps {
  currentVersion?: string
  registerSw?: typeof registerSW
  fetchRemoteVersion?: (now: number) => Promise<string | null>
  reloadPage?: () => void
  getRegistration?: () => Promise<ServiceWorkerRegistration | undefined>
  addControllerChangeListener?: (listener: () => void) => () => void
}

async function defaultFetchRemoteVersion(now: number): Promise<string | null> {
  try {
    const response = await fetch(`/version.json?t=${now}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    })
    if (!response.ok) return null
    const data = (await response.json()) as { version?: string }
    return typeof data.version === 'string' && data.version.length > 0 ? data.version : null
  } catch {
    return null
  }
}

function defaultReloadPage(): void {
  window.location.reload()
}

async function defaultGetRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined
  return navigator.serviceWorker.getRegistration()
}

function defaultAddControllerChangeListener(listener: () => void): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {}
  }
  navigator.serviceWorker.addEventListener('controllerchange', listener)
  return () => navigator.serviceWorker.removeEventListener('controllerchange', listener)
}

export function usePwaUpdater(
  options: { isBusy: boolean },
  deps?: PwaUpdaterDeps,
): PwaUpdaterState {
  const { isBusy } = options
  const location = useLocation()
  const [availableVersion, setAvailableVersion] = useState<string | null>(null)
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null)
  const [isApplying, setIsApplying] = useState(false)

  const depsRef = useRef({
    currentVersion: deps?.currentVersion ?? __APP_VERSION__,
    registerSw: deps?.registerSw ?? registerSW,
    fetchRemoteVersion: deps?.fetchRemoteVersion ?? defaultFetchRemoteVersion,
    reloadPage: deps?.reloadPage ?? defaultReloadPage,
    getRegistration: deps?.getRegistration ?? defaultGetRegistration,
    addControllerChangeListener:
      deps?.addControllerChangeListener ?? defaultAddControllerChangeListener,
    hasCustomRegisterSw: Boolean(deps?.registerSw),
  })
  depsRef.current = {
    currentVersion: deps?.currentVersion ?? __APP_VERSION__,
    registerSw: deps?.registerSw ?? registerSW,
    fetchRemoteVersion: deps?.fetchRemoteVersion ?? defaultFetchRemoteVersion,
    reloadPage: deps?.reloadPage ?? defaultReloadPage,
    getRegistration: deps?.getRegistration ?? defaultGetRegistration,
    addControllerChangeListener:
      deps?.addControllerChangeListener ?? defaultAddControllerChangeListener,
    hasCustomRegisterSw: Boolean(deps?.registerSw),
  }

  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)
  const hasWaitingSwRef = useRef(false)
  const reloadOnControlRef = useRef(false)
  const hasReloadedRef = useRef(false)
  const lastCheckAtRef = useRef(0)
  const cleanupPendingReloadRef = useRef<(() => void) | null>(null)

  const reloadOnce = useCallback(() => {
    if (hasReloadedRef.current) return
    hasReloadedRef.current = true
    cleanupPendingReloadRef.current?.()
    cleanupPendingReloadRef.current = null
    depsRef.current.reloadPage()
  }, [])

  /** Promotes a waiting SW that already matches __APP_VERSION__ without showing a banner or reloading. */
  const silentlyActivateWaitingSw = useCallback(async () => {
    reloadOnControlRef.current = false
    hasWaitingSwRef.current = false
    if (updateSwRef.current) {
      await updateSwRef.current(false)
      return
    }
    const registration = await depsRef.current.getRegistration()
    registration?.waiting?.postMessage({ type: 'SKIP_WAITING' })
  }, [])

  const checkRemoteVersion = useCallback(
    async (force = false) => {
      const now = Date.now()
      if (!force && now - lastCheckAtRef.current < MIN_CHECK_INTERVAL_MS) return
      lastCheckAtRef.current = now

      const remoteVersion = await depsRef.current.fetchRemoteVersion(now)
      if (!remoteVersion) return

      if (remoteVersion === depsRef.current.currentVersion) {
        setAvailableVersion(null)
        if (hasWaitingSwRef.current) {
          await silentlyActivateWaitingSw()
        }
        return
      }

      setAvailableVersion(remoteVersion)
    },
    [silentlyActivateWaitingSw],
  )

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      (!depsRef.current.hasCustomRegisterSw && !('serviceWorker' in navigator))
    ) {
      return
    }

    let updateCheckInterval: number | undefined

    const updateSW = depsRef.current.registerSw({
      immediate: true,
      onNeedReload() {
        if (reloadOnControlRef.current) {
          reloadOnce()
        }
      },
      onNeedRefresh() {
        hasWaitingSwRef.current = true
        void checkRemoteVersion(true)
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return
        updateCheckInterval = window.setInterval(() => {
          void registration.update()
        }, 5 * 60 * 1000)
      },
    })

    updateSwRef.current = updateSW

    return () => {
      if (updateCheckInterval !== undefined) {
        window.clearInterval(updateCheckInterval)
      }
      cleanupPendingReloadRef.current?.()
      cleanupPendingReloadRef.current = null
    }
  }, [checkRemoteVersion, reloadOnce])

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
    reloadOnControlRef.current = true

    try {
      const registration = await depsRef.current.getRegistration()
      if (registration?.waiting || hasWaitingSwRef.current) {
        const removeListener = depsRef.current.addControllerChangeListener(() => {
          reloadOnce()
        })
        const fallbackTimer = window.setTimeout(() => {
          reloadOnce()
        }, SKIP_WAITING_FALLBACK_TIMEOUT_MS)

        cleanupPendingReloadRef.current?.()
        cleanupPendingReloadRef.current = () => {
          window.clearTimeout(fallbackTimer)
          removeListener()
        }

        if (hasWaitingSwRef.current && updateSwRef.current) {
          await updateSwRef.current(true)
        } else if (registration?.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' })
        }
        return
      }

      reloadOnce()
    } catch {
      reloadOnce()
    }
  }, [isBusy, isApplying, reloadOnce])

  const dismiss = useCallback(() => {
    setDismissedVersion(availableVersion)
  }, [availableVersion])

  return {
    updateAvailable: availableVersion !== null && availableVersion !== dismissedVersion,
    isApplying,
    applyUpdate,
    dismiss,
  }
}
