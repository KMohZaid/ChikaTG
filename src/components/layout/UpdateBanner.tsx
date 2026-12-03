import { RefreshCw, X } from 'lucide-react'
import { useAccounts } from '../../context/AccountContext'
import { usePwaUpdater } from '../../lib/pwa-updater'

export function UpdateBanner() {
  const { isPurging } = useAccounts()
  const { updateAvailable, isApplying, applyUpdate, dismiss } = usePwaUpdater({
    isBusy: isPurging,
  })

  if (!updateAvailable) return null

  return (
    <div
      role="status"
      className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm shadow-2xl backdrop-blur-md"
    >
      <div className="flex-1">
        <p className="font-semibold text-zinc-100">Update available</p>
        <p className="text-xs text-zinc-400">
          {isPurging
            ? 'New version ready — refresh once your current cleanup finishes.'
            : 'A newer version of ChikaTG is ready to load.'}
        </p>
      </div>
      <button
        type="button"
        disabled={isPurging || isApplying}
        onClick={() => void applyUpdate()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RefreshCw className={`size-3.5 ${isApplying ? 'animate-spin' : ''}`} />
        Refresh
      </button>
      <button
        type="button"
        aria-label="Dismiss update notice"
        onClick={dismiss}
        className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
