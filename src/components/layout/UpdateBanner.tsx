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
      className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-2xl border border-primary-300/30 bg-background-100 px-4 py-3 text-sm shadow-2xl backdrop-blur-md"
    >
      <div className="flex-1">
        <p className="font-semibold text-text-950">Update available</p>
        <p className="text-xs text-text-700">
          {isPurging
            ? 'New version ready — refresh once your current cleanup finishes.'
            : 'A newer version of ChikaTG is ready to load.'}
        </p>
      </div>
      <button
        type="button"
        disabled={isPurging || isApplying}
        onClick={() => void applyUpdate()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-accent-500 px-3 py-1.5 text-xs font-semibold text-[#f5f0f0] transition hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RefreshCw className={`size-3.5 ${isApplying ? 'animate-spin' : ''}`} />
        Refresh
      </button>
      <button
        type="button"
        aria-label="Dismiss update notice"
        onClick={dismiss}
        className="rounded-lg p-1 text-text-600 transition hover:bg-background-200 hover:text-text-950"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
