import { PauseCircle, Square } from 'lucide-react'

interface FloodWaitToastProps {
  secondsRemaining: number
  contextLabel?: string
  onStop?: () => void
}

export function FloodWaitToast({
  secondsRemaining,
  contextLabel,
  onStop,
}: FloodWaitToastProps) {
  if (secondsRemaining <= 0) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 flex w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 rounded-2xl border border-amber-500/40 bg-zinc-900 px-4 py-3 text-xs text-zinc-100 shadow-2xl backdrop-blur-md"
    >
      <PauseCircle className="size-5 shrink-0 text-amber-400" />
      <div className="min-w-0 flex-1">
        {contextLabel && (
          <p className="truncate font-semibold text-zinc-50">{contextLabel}</p>
        )}
        <p className="text-zinc-300">
          Telegram asked us to pause — auto-resuming in{' '}
          <strong className="tabular-nums text-white">{secondsRemaining}s</strong>
        </p>
      </div>
      {onStop && (
        <button
          type="button"
          onClick={onStop}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 font-semibold text-zinc-100 transition hover:bg-zinc-700"
        >
          <Square className="size-3 text-red-400" />
          <span>Stop</span>
        </button>
      )}
    </div>
  )
}
