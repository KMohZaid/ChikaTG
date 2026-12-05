import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RegisterSWOptions } from 'virtual:pwa-register'
import { usePwaUpdater, type PwaUpdaterDeps } from './pwa-updater'

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn(),
}))

function createHarness(overrides?: Partial<PwaUpdaterDeps>) {
  let swOptions: RegisterSWOptions = {}
  const updateSwMock = vi.fn(async (_reloadPage?: boolean) => {})
  const reloadPage = vi.fn()
  const fetchRemoteVersion = vi.fn(async () => 'v1')
  const getRegistration = vi.fn(async () => undefined as ServiceWorkerRegistration | undefined)
  const controllerListeners = new Set<() => void>()

  const registerSw = vi.fn((options: RegisterSWOptions = {}) => {
    swOptions = options
    return updateSwMock
  })

  const addControllerChangeListener = vi.fn((listener: () => void) => {
    controllerListeners.add(listener)
    return () => {
      controllerListeners.delete(listener)
    }
  })

  const deps: PwaUpdaterDeps = {
    currentVersion: 'v1',
    registerSw: registerSw as unknown as NonNullable<PwaUpdaterDeps['registerSw']>,
    fetchRemoteVersion,
    reloadPage,
    getRegistration,
    addControllerChangeListener,
    ...overrides,
  }

  return {
    deps,
    updateSwMock,
    reloadPage,
    fetchRemoteVersion,
    getRegistration,
    getSwOptions: () => swOptions,
    emitControllerChange: () => {
      for (const listener of controllerListeners) {
        listener()
      }
    },
  }
}

function wrapper({ children }: { children: ReactNode }) {
  return createElement(MemoryRouter, null, children)
}

describe('usePwaUpdater', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('silently activates a waiting SW without banner or reload when already on latest', async () => {
    const h = createHarness()
    const { result } = renderHook(() => usePwaUpdater({ isBusy: false }, h.deps), { wrapper })

    await waitFor(() => {
      expect(h.fetchRemoteVersion).toHaveBeenCalledTimes(1)
    })

    act(() => {
      h.getSwOptions().onNeedRefresh?.()
    })

    await waitFor(() => {
      expect(h.updateSwMock).toHaveBeenCalledWith(false)
    })
    expect(result.current.updateAvailable).toBe(false)

    act(() => {
      h.getSwOptions().onNeedReload?.()
    })
    expect(h.reloadPage).not.toHaveBeenCalled()
  })

  it('shows update banner when /version.json differs from current build without auto-activating', async () => {
    const h = createHarness({
      fetchRemoteVersion: vi.fn(async () => 'v2'),
    })
    const { result } = renderHook(() => usePwaUpdater({ isBusy: false }, h.deps), { wrapper })

    await waitFor(() => {
      expect(result.current.updateAvailable).toBe(true)
    })

    expect(h.updateSwMock).not.toHaveBeenCalled()
    expect(h.reloadPage).not.toHaveBeenCalled()
  })

  it('waits for controllerchange / onNeedReload when applyUpdate runs with a waiting SW', async () => {
    const h = createHarness({
      fetchRemoteVersion: vi.fn(async () => 'v2'),
    })
    const { result } = renderHook(() => usePwaUpdater({ isBusy: false }, h.deps), { wrapper })

    await waitFor(() => {
      expect(result.current.updateAvailable).toBe(true)
    })

    act(() => {
      h.getSwOptions().onNeedRefresh?.()
    })

    await act(async () => {
      await result.current.applyUpdate()
    })

    expect(h.updateSwMock).toHaveBeenCalledWith(true)
    expect(h.reloadPage).not.toHaveBeenCalled()

    act(() => {
      h.emitControllerChange()
      h.getSwOptions().onNeedReload?.()
    })

    expect(h.reloadPage).toHaveBeenCalledTimes(1)
  })

  it('falls back to reloading after 2500ms if controllerchange never fires', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-03T13:45:00Z'))

    const h = createHarness({
      fetchRemoteVersion: vi.fn(async () => 'v2'),
    })
    const { result } = renderHook(() => usePwaUpdater({ isBusy: false }, h.deps), { wrapper })

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.updateAvailable).toBe(true)

    act(() => {
      h.getSwOptions().onNeedRefresh?.()
    })

    await act(async () => {
      await result.current.applyUpdate()
    })

    expect(h.reloadPage).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500)
    })

    expect(h.reloadPage).toHaveBeenCalledTimes(1)
  })

  it('reloads immediately when applyUpdate runs with no waiting SW', async () => {
    const h = createHarness({
      fetchRemoteVersion: vi.fn(async () => 'v2'),
    })
    const { result } = renderHook(() => usePwaUpdater({ isBusy: false }, h.deps), { wrapper })

    await waitFor(() => {
      expect(result.current.updateAvailable).toBe(true)
    })

    await act(async () => {
      await result.current.applyUpdate()
    })

    expect(h.updateSwMock).not.toHaveBeenCalled()
    expect(h.reloadPage).toHaveBeenCalledTimes(1)
  })

  it('treats applyUpdate as a no-op while isBusy is true', async () => {
    const h = createHarness({
      fetchRemoteVersion: vi.fn(async () => 'v2'),
    })
    const { result } = renderHook(() => usePwaUpdater({ isBusy: true }, h.deps), { wrapper })

    await waitFor(() => {
      expect(result.current.updateAvailable).toBe(true)
    })

    await act(async () => {
      await result.current.applyUpdate()
    })

    expect(h.updateSwMock).not.toHaveBeenCalled()
    expect(h.reloadPage).not.toHaveBeenCalled()
    expect(result.current.isApplying).toBe(false)
  })

  it('keeps banner dismissed across same-version polls and re-shows on a newer version', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-03T13:45:00Z'))

    let remoteVersion = 'v2'
    const fetchRemoteVersion = vi.fn(async () => remoteVersion)
    const h = createHarness({ fetchRemoteVersion })
    const { result } = renderHook(() => usePwaUpdater({ isBusy: false }, h.deps), { wrapper })

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.updateAvailable).toBe(true)

    act(() => {
      result.current.dismiss()
    })
    expect(result.current.updateAvailable).toBe(false)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000)
      window.dispatchEvent(new Event('focus'))
      await Promise.resolve()
    })
    expect(fetchRemoteVersion).toHaveBeenCalledTimes(2)
    expect(result.current.updateAvailable).toBe(false)

    remoteVersion = 'v3'
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000)
      window.dispatchEvent(new Event('focus'))
      await Promise.resolve()
    })
    expect(fetchRemoteVersion).toHaveBeenCalledTimes(3)
    expect(result.current.updateAvailable).toBe(true)
  })
})
