import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HoldConfirmButton } from './HoldConfirmButton'

describe('HoldConfirmButton', () => {
  let now = 0

  beforeEach(() => {
    now = 0
    vi.useFakeTimers()
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      return setTimeout(() => {
        now += 1000
        cb(now)
      }, 16) as unknown as number
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      clearTimeout(id)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('does not confirm if released before 4 seconds', () => {
    const onConfirm = vi.fn()
    render(<HoldConfirmButton onConfirm={onConfirm} />)

    const button = screen.getByRole('button')
    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' })

    act(() => {
      vi.advanceTimersByTime(50) // advances 3 frames -> 3000ms (< 4000ms)
    })
    fireEvent.pointerUp(button)

    act(() => {
      vi.advanceTimersByTime(100)
    })

    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('cancels when pointer leaves the button', () => {
    const onConfirm = vi.fn()
    render(<HoldConfirmButton onConfirm={onConfirm} />)

    const button = screen.getByRole('button')
    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' })
    act(() => {
      vi.advanceTimersByTime(32)
    })
    fireEvent.pointerLeave(button)
    act(() => {
      vi.advanceTimersByTime(100)
    })

    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('fires onConfirm exactly once when held for full 4 seconds', () => {
    const onConfirm = vi.fn()
    render(<HoldConfirmButton onConfirm={onConfirm} />)

    const button = screen.getByRole('button')
    fireEvent.pointerDown(button, { button: 0, pointerType: 'mouse' })

    act(() => {
      vi.advanceTimersByTime(120) // 4+ frames -> >= 4000ms
    })

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('supports keyboard Space hold', () => {
    const onConfirm = vi.fn()
    render(<HoldConfirmButton onConfirm={onConfirm} />)

    const button = screen.getByRole('button')
    fireEvent.keyDown(button, { key: ' ' })

    act(() => {
      vi.advanceTimersByTime(120)
    })

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
