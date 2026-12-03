import type { tl } from '@mtcute/web'

export type CredentialPresetId = 'chikatg-default' | 'telegram-web' | 'telegram-desktop' | 'custom'

export interface CustomApiConfig {
  apiId: string
  apiHash: string
  deviceModel?: string
  systemVersion?: string
  appVersion?: string
  langCode?: string
  langPack?: string
  systemLangCode?: string
}

export interface CredentialPresetOption {
  id: CredentialPresetId
  label: string
  description: string
  note?: string
  recommended?: boolean
  apiId?: number
  apiHash?: string
  initConnectionOptions?: Partial<Omit<tl.RawInitConnectionRequest, 'apiId' | 'query'>>
}

export interface ResolvedCredentials {
  apiId: number
  apiHash: string
  initConnectionOptions?: Partial<Omit<tl.RawInitConnectionRequest, 'apiId' | 'query'>>
}

export interface EnvCredentialInput {
  apiId?: string
  apiHash?: string
}

function readDefaultEnvCredentials(envOverride?: EnvCredentialInput): { apiId: number; apiHash: string } | null {
  const rawId = (envOverride?.apiId ?? import.meta.env.VITE_API_ID ?? '').toString().trim()
  const rawHash = (envOverride?.apiHash ?? import.meta.env.VITE_API_HASH ?? '').toString().trim()
  if (!rawId || !rawHash) return null

  const numericId = Number(rawId)
  if (!Number.isInteger(numericId) || numericId <= 0) return null

  return { apiId: numericId, apiHash: rawHash }
}

const PUBLIC_PRESETS: CredentialPresetOption[] = [
  {
    id: 'telegram-web',
    label: 'Telegram Web',
    description: 'Uses Telegram’s open-source Web client keys. QR login works smoothly.',
    apiId: 2496,
    apiHash: '8da85b0d5bfe62527e5b244c209159c3',
    initConnectionOptions: {
      deviceModel: 'Chrome',
      systemVersion: 'Web',
      appVersion: '10.9.0 A',
      langPack: 'weba',
      langCode: 'en',
      systemLangCode: 'en',
    },
  },
  {
    id: 'telegram-desktop',
    label: 'Telegram Desktop',
    description: 'Uses Telegram’s open-source Desktop client keys.',
    apiId: 2040,
    apiHash: 'b18441a1ff607e10a989891a5462e627',
    initConnectionOptions: {
      deviceModel: 'Desktop',
      systemVersion: 'Linux',
      appVersion: '5.10.0',
      langPack: 'tdesktop',
      langCode: 'en',
      systemLangCode: 'en',
    },
  },
  {
    id: 'custom',
    label: 'Custom API ID & Hash',
    note: 'Use custom if you want to be safe',
    description: 'Enter your own keys from my.telegram.org for full control.',
  },
]

export function getAvailablePresets(envOverride?: EnvCredentialInput): CredentialPresetOption[] {
  const envCreds = readDefaultEnvCredentials(envOverride)
  const list: CredentialPresetOption[] = []

  if (envCreds) {
    list.push({
      id: 'chikatg-default',
      label: 'ChikaTG Default',
      description: 'Ready-to-use credentials configured for this ChikaTG site.',
      recommended: true,
      apiId: envCreds.apiId,
      apiHash: envCreds.apiHash,
      initConnectionOptions: {
        deviceModel: 'ChikaTG Web',
        systemVersion: 'Browser',
        appVersion: '0.1.0',
        langCode: 'en',
        systemLangCode: 'en',
      },
    })
  }

  for (const preset of PUBLIC_PRESETS) {
    if (!envCreds && preset.id === 'telegram-web') {
      list.push({ ...preset, recommended: true })
    } else {
      list.push(preset)
    }
  }

  return list
}

export function getDefaultPresetId(envOverride?: EnvCredentialInput): CredentialPresetId {
  return readDefaultEnvCredentials(envOverride) ? 'chikatg-default' : 'telegram-web'
}

export function resolveClientCredentials(
  presetId: CredentialPresetId,
  customApi?: CustomApiConfig,
  envOverride?: EnvCredentialInput,
): ResolvedCredentials {
  if (presetId === 'custom') {
    const rawId = customApi?.apiId.trim() ?? ''
    const rawHash = customApi?.apiHash.trim() ?? ''
    const apiId = Number(rawId)

    if (!Number.isInteger(apiId) || apiId <= 0) {
      throw new Error('Please enter a valid numeric API ID.')
    }
    if (!/^[a-fA-F0-9]{16,64}$/.test(rawHash) && rawHash.length < 16) {
      throw new Error('Please enter a valid API Hash from my.telegram.org.')
    }

    const initConnectionOptions: ResolvedCredentials['initConnectionOptions'] = {}
    if (customApi?.deviceModel?.trim()) initConnectionOptions.deviceModel = customApi.deviceModel.trim()
    if (customApi?.systemVersion?.trim()) initConnectionOptions.systemVersion = customApi.systemVersion.trim()
    if (customApi?.appVersion?.trim()) initConnectionOptions.appVersion = customApi.appVersion.trim()
    if (customApi?.langCode?.trim()) initConnectionOptions.langCode = customApi.langCode.trim()
    if (customApi?.langPack?.trim()) initConnectionOptions.langPack = customApi.langPack.trim()
    if (customApi?.systemLangCode?.trim()) initConnectionOptions.systemLangCode = customApi.systemLangCode.trim()

    return {
      apiId,
      apiHash: rawHash,
      initConnectionOptions: Object.keys(initConnectionOptions).length > 0 ? initConnectionOptions : undefined,
    }
  }

  const presets = getAvailablePresets(envOverride)
  const found = presets.find((item) => item.id === presetId)
  if (!found || !found.apiId || !found.apiHash) {
    const fallback = presets.find((item) => item.id === 'telegram-web')!
    return {
      apiId: fallback.apiId!,
      apiHash: fallback.apiHash!,
      initConnectionOptions: fallback.initConnectionOptions,
    }
  }

  return {
    apiId: found.apiId,
    apiHash: found.apiHash,
    initConnectionOptions: found.initConnectionOptions,
  }
}
