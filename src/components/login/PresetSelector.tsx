import { ChevronDown, Info, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import {
  getAvailablePresets,
  type CredentialPresetId,
  type CustomApiConfig,
} from '../../lib/api-presets'
import { cn } from '../../lib/utils'

interface PresetSelectorProps {
  presetId: CredentialPresetId
  customApi: CustomApiConfig
  onApply: (presetId: CredentialPresetId, customApi: CustomApiConfig) => void
  disabled?: boolean
}

export function PresetSelector({
  presetId,
  customApi,
  onApply,
  disabled = false,
}: PresetSelectorProps) {
  const presets = getAvailablePresets()
  const [expanded, setExpanded] = useState(false)
  const [draftPresetId, setDraftPresetId] = useState<CredentialPresetId>(presetId)
  const [draftCustom, setDraftCustom] = useState<CustomApiConfig>(customApi)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const activePreset = presets.find((p) => p.id === presetId) ?? presets[0]

  const handleSelectPreset = (nextId: CredentialPresetId) => {
    setDraftPresetId(nextId)
    setValidationError(null)
    if (nextId !== 'custom') {
      onApply(nextId, draftCustom)
      setExpanded(false)
    }
  }

  const handleApplyCustom = () => {
    const idNum = Number(draftCustom.apiId.trim())
    const hash = draftCustom.apiHash.trim()
    if (!Number.isInteger(idNum) || idNum <= 0) {
      setValidationError('Enter a valid numeric API ID from my.telegram.org.')
      return
    }
    if (hash.length < 16) {
      setValidationError('Enter the full API Hash from my.telegram.org.')
      return
    }
    setValidationError(null)
    onApply('custom', {
      ...draftCustom,
      apiId: draftCustom.apiId.trim(),
      apiHash: hash,
    })
    setExpanded(false)
  }

  return (
    <div className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs text-zinc-400 transition hover:text-zinc-100 disabled:opacity-50"
      >
        <span className="flex items-center gap-2">
          <ShieldCheck className="size-4 shrink-0 text-blue-400" />
          <span>
            Connection: <strong className="font-semibold text-zinc-100">{activePreset.label}</strong>
          </span>
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-blue-400">
          Change
          <ChevronDown className={cn('size-3.5 transition-transform', expanded && 'rotate-180')} />
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-zinc-800 px-4 py-4">
          <p className="text-xs leading-relaxed text-zinc-400">
            Choose which Telegram app keys this browser uses to log in. Built-in options work right away without setup.
          </p>

          <div className="space-y-2">
            {presets.map((option) => {
              const selected = draftPresetId === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectPreset(option.id)}
                  className={cn(
                    'flex w-full flex-col gap-1 rounded-xl border px-3.5 py-2.5 text-left transition',
                    selected
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-zinc-100">{option.label}</span>
                    {option.recommended && (
                      <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-300">
                        Recommended
                      </span>
                    )}
                    {option.note && (
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                        {option.note}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">{option.description}</p>
                </button>
              )
            })}
          </div>

          {draftPresetId === 'custom' && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
              <div className="flex items-start gap-2 rounded-lg bg-zinc-900 p-2.5 text-xs text-zinc-300">
                <Info className="mt-0.5 size-4 shrink-0 text-blue-400" />
                <span>
                  Use custom if you want to be safe. You can create free personal keys anytime at{' '}
                  <a
                    href="https://my.telegram.org/apps"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-blue-400 underline hover:text-blue-300"
                  >
                    my.telegram.org
                  </a>
                  .
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <label className="space-y-1 sm:col-span-1">
                  <span className="block text-xs font-medium text-zinc-300">API ID</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="2040"
                    value={draftCustom.apiId}
                    onChange={(e) =>
                      setDraftCustom((prev) => ({
                        ...prev,
                        apiId: e.target.value.replace(/\D/g, ''),
                      }))
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="block text-xs font-medium text-zinc-300">API Hash</span>
                  <input
                    type="text"
                    placeholder="b18441a1ff607e10..."
                    value={draftCustom.apiHash}
                    onChange={(e) =>
                      setDraftCustom((prev) => ({
                        ...prev,
                        apiHash: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
                  />
                </label>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((prev) => !prev)}
                  className="text-xs font-medium text-zinc-400 underline-offset-2 hover:text-zinc-100 hover:underline"
                >
                  {showAdvanced ? 'Hide optional device fields' : 'Show optional device fields'}
                </button>

                {showAdvanced && (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder="Device model (e.g. Desktop)"
                      value={draftCustom.deviceModel ?? ''}
                      onChange={(e) =>
                        setDraftCustom((prev) => ({ ...prev, deviceModel: e.target.value }))
                      }
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="App version (e.g. 1.0.0)"
                      value={draftCustom.appVersion ?? ''}
                      onChange={(e) =>
                        setDraftCustom((prev) => ({ ...prev, appVersion: e.target.value }))
                      }
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="System version"
                      value={draftCustom.systemVersion ?? ''}
                      onChange={(e) =>
                        setDraftCustom((prev) => ({ ...prev, systemVersion: e.target.value }))
                      }
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Language code (e.g. en)"
                      value={draftCustom.langCode ?? ''}
                      onChange={(e) =>
                        setDraftCustom((prev) => ({ ...prev, langCode: e.target.value }))
                      }
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {validationError && (
                <p className="text-xs font-medium text-red-400">{validationError}</p>
              )}

              <button
                type="button"
                disabled={disabled}
                onClick={handleApplyCustom}
                className="w-full rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
              >
                Use these custom credentials
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
