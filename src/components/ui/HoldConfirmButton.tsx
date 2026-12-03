import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/utils'

interface HoldConfirmButtonProps {
  durationMs?: number
  label?: string
  holdingLabel?: string
  onConfirm: () => void
  disabled?: boolean
  className?: string
}

export function HoldConfirmButton({
  durationMs = 4000,
  label = 'Hold for 4s to confirm delete',
  holdingLabel = 'Keep holding to confirm...',
  onConfirm,
  disabled = false,
  className,
}: HoldConfirmButtonProps) {
  const [isHolding, setIsHolding] = useState(false)
  const [progress, setProgress] = useState(0)

  const rafRef = useRef<number | null>(null)
  const startTimeRef = useRef<number | null>(null)
  const completedRef = useRef(false)
  const holdingRef = useRef(false)

  const cancelHold = useCallback(() => {
    holdingRef.current = false
    startTimeRef.current = null
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    setIsHolding(false)
    setProgress(0)
  }, [])

  const startHold = useCallback(() => {
    if (disabled || holdingRef.current) return
    completedRef.current = false
    holdingRef.current = true
    startTimeRef.current = performance.now()
    setIsHolding(true)
    setProgress(0)

    const tick = (now: number) => {
      if (!holdingRef.current || startTimeRef.current === null) return
      const elapsed = now - startTimeRef.current
      const ratio = Math.min(elapsed / durationMs, 1)
      setProgress(ratio)

      if (ratio >= 1) {
        holdingRef.current = false
        startTimeRef.current = null
        rafRef.current = null
        setIsHolding(false)
        setProgress(1)
        if (!completedRef.current) {
          completedRef.current = true
          onConfirm()
        }
        return
      }

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
  }, [disabled, durationMs, onConfirm])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  const remainingSeconds = Math.max(0, ((1 - progress) * durationMs) / 1000)

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return
        startHold()
      }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onPointerLeave={cancelHold}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault()
          startHold()
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          cancelHold()
        }
      }}
      onBlur={cancelHold}
      aria-label={label}
      className={cn(
        'relative select-none overflow-hidden rounded-xl border border-accent-400/50 bg-accent-700/90 px-5 py-3.5 text-sm font-semibold text-[#f5f0f0] shadow-lg transition-transform active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      {/* Animated fill overlay */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 bg-accent-500 transition-none"
        style={{ width: `${Math.round(progress * 1000) / 10}%` }}
      />
      <span className="relative z-10 flex items-center justify-center gap-2">
        <span>{isHolding ? holdingLabel : label}</span>
        {isHolding && (
          <span className="rounded-md bg-black/25 px-2 py-0.5 text-xs font-bold tabular-nums">
            {remainingSeconds.toFixed(1)}s
          </span>
        )}
      </span>
    </button>
  )
}
