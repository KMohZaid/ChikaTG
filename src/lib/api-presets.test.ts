import { describe, expect, it } from 'vitest'
import {
  getAvailablePresets,
  getDefaultPresetId,
  resolveClientCredentials,
} from './api-presets'

describe('api-presets', () => {
  it('lists public Telegram Web, Telegram Desktop, and Custom presets when env is blank', () => {
    const presets = getAvailablePresets({ apiId: '', apiHash: '' })
    expect(presets.map((p) => p.id)).toEqual([
      'telegram-web',
      'telegram-desktop',
      'custom',
    ])
    expect(getDefaultPresetId({ apiId: '', apiHash: '' })).toBe('telegram-web')
    expect(presets.find((p) => p.id === 'custom')?.note).toBe(
      'Use custom if you want to be safe',
    )
  })

  it('includes ChikaTG Default first when env credentials are provided', () => {
    const env = { apiId: '123456', apiHash: '0123456789abcdef0123456789abcdef' }
    const presets = getAvailablePresets(env)
    expect(presets[0].id).toBe('chikatg-default')
    expect(getDefaultPresetId(env)).toBe('chikatg-default')
    expect(resolveClientCredentials('chikatg-default', undefined, env).apiId).toBe(123456)
  })

  it('validates custom credentials properly', () => {
    expect(() =>
      resolveClientCredentials('custom', { apiId: 'abc', apiHash: '1234567890abcdef' }),
    ).toThrow(/API ID/i)

    expect(() =>
      resolveClientCredentials('custom', { apiId: '2040', apiHash: 'short' }),
    ).toThrow(/API Hash/i)

    const valid = resolveClientCredentials('custom', {
      apiId: '2040',
      apiHash: 'b18441a1ff607e10a989891a5462e627',
      deviceModel: 'MyBrowser',
    })
    expect(valid.apiId).toBe(2040)
    expect(valid.initConnectionOptions?.deviceModel).toBe('MyBrowser')
  })
})
