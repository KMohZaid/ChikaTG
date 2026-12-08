import { tl } from '@mtcute/web'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat().format(value)
}

/**
 * Formats stored phone digits into readable international groups.
 * Never alters digits, only improves visual spacing.
 */
export function formatPhoneNumber(raw?: string | null): string {
  if (!raw) return 'Phone hidden'
  const digits = raw.replace(/\D/g, '')
  if (!digits) return 'Phone hidden'

  if (digits.startsWith('1') && digits.length === 11) {
    return `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`
  }
  if (digits.startsWith('91') && digits.length === 12) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
  }
  if (digits.startsWith('44') && digits.length >= 11) {
    return `+44 ${digits.slice(2, 6)} ${digits.slice(6)}`
  }
  if (digits.startsWith('7') && digits.length === 11) {
    return `+7 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`
  }

  // Generic international grouping: +<1-3cc> <groups of 3-4>
  const ccLen = digits.length > 10 ? digits.length - 10 : Math.min(2, Math.max(1, digits.length - 7))
  const cc = digits.slice(0, ccLen)
  const rest = digits.slice(ccLen)
  const chunks = rest.match(/.{1,3}/g)?.join(' ') ?? rest
  return `+${cc} ${chunks}`.trim()
}

export function parseFloodWaitSeconds(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null

  const maybeSeconds = (err as { seconds?: unknown }).seconds
  if (typeof maybeSeconds === 'number' && Number.isFinite(maybeSeconds) && maybeSeconds >= 0) {
    return Math.max(1, Math.ceil(maybeSeconds))
  }

  const text = (err as { text?: unknown }).text
  const msg = err instanceof Error ? err.message : ''
  const source = typeof text === 'string' ? text : msg
  const match = source.match(/(?:FLOOD_WAIT_|SLOWMODE_WAIT_|FLOOD_PREMIUM_WAIT_)(\d+)/)
  if (match) {
    return Math.max(1, Number(match[1]))
  }

  return null
}

export function isSessionPasswordNeededError(err: unknown): boolean {
  if (tl.RpcError.is(err, 'SESSION_PASSWORD_NEEDED')) return true
  if (err && typeof err === 'object') {
    const text = (err as { text?: unknown }).text
    if (text === 'SESSION_PASSWORD_NEEDED') return true
  }
  return err instanceof Error && err.message.includes('SESSION_PASSWORD_NEEDED')
}

export function isSrpIdInvalidError(err: unknown): boolean {
  if (tl.RpcError.is(err, 'SRP_ID_INVALID')) return true
  if (err && typeof err === 'object') {
    const text = (err as { text?: unknown }).text
    if (text === 'SRP_ID_INVALID') return true
  }
  return err instanceof Error && err.message.includes('SRP_ID_INVALID')
}

export function isUnauthorizedSessionError(err: unknown): boolean {
  if (tl.RpcError.is(err)) {
    if (err.code === 401) return true
    if (
      err.text === 'AUTH_KEY_UNREGISTERED' ||
      err.text === 'SESSION_REVOKED' ||
      err.text === 'SESSION_EXPIRED' ||
      err.text === 'USER_DEACTIVATED' ||
      err.text === 'USER_DEACTIVATED_BAN'
    ) {
      return true
    }
  }
  if (err instanceof Error) {
    return /AUTH_KEY_UNREGISTERED|SESSION_REVOKED|SESSION_EXPIRED/.test(err.message)
  }
  return false
}

export function friendlyTelegramError(err: unknown): string {
  const floodWait = parseFloodWaitSeconds(err)
  if (floodWait !== null) {
    return `Telegram asked us to pause for ${floodWait} second${floodWait === 1 ? '' : 's'} before trying again.`
  }

  if (tl.RpcError.is(err)) {
    switch (err.text) {
      case 'PHONE_NUMBER_INVALID':
        return 'That phone number does not look valid. Double-check the country code and digits.'
      case 'PHONE_NUMBER_BANNED':
        return 'This phone number is currently restricted by Telegram.'
      case 'PHONE_CODE_INVALID':
        return 'That login code was incorrect. Please check and try again.'
      case 'PHONE_CODE_EXPIRED':
        return 'That login code expired. Request a fresh code or start over.'
      case 'PASSWORD_HASH_INVALID':
        return 'Incorrect 2-Step Verification password. Please try again.'
      case 'SRP_ID_INVALID':
        return 'The verification challenge expired. Please submit your password again.'
      case 'API_ID_INVALID':
        return 'The selected API ID or API Hash was rejected by Telegram. Try another connection preset or check your custom keys.'
      case 'API_ID_PUBLISHED_FLOOD':
        return 'This public preset is temporarily busy. Try switching to another preset or using custom keys.'
      case 'AUTH_KEY_UNREGISTERED':
      case 'SESSION_REVOKED':
      case 'SESSION_EXPIRED':
        return 'Your Telegram session expired or was signed out from another device. Please log in again.'
      case 'USER_DEACTIVATED':
      case 'USER_DEACTIVATED_BAN':
        return 'This Telegram account appears to be deactivated.'
      case 'CHAT_ADMIN_REQUIRED':
        return 'Telegram blocked deleting one or more messages in this group because of group permissions.'
      case 'CHANNEL_PRIVATE':
        return 'This group is no longer accessible to your account.'
      case 'MESSAGE_DELETE_FORBIDDEN':
        return 'Telegram did not allow removing some older or protected messages in this group.'
      default:
        break
    }
  }

  if (err instanceof Error && err.message) {
    const cleaned = err.message.trim()
    if (cleaned.includes('API_ID_INVALID')) {
      return 'The API ID or API Hash was rejected by Telegram.'
    }
    if (cleaned.includes('PHONE_CODE_INVALID')) {
      return 'That login code was incorrect. Please check and try again.'
    }
    if (cleaned.includes('PASSWORD_HASH_INVALID')) {
      return 'Incorrect 2-Step Verification password. Please try again.'
    }
    if (cleaned.includes('SRP_ID_INVALID')) {
      return 'The verification challenge expired. Please submit your password again.'
    }
    if (cleaned.includes('WebSocket')) {
      return 'Could not reach Telegram right now. Check your internet connection and try again.'
    }
    return cleaned
  }

  return 'Something unexpected went wrong while talking to Telegram. Please try again.'
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}
