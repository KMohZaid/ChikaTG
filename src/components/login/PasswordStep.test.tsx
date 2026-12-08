import type { TelegramClient, User } from '@mtcute/web'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PasswordStep } from './PasswordStep'

describe('PasswordStep', () => {
  it('fetches account.getPassword and shows the 2FA password hint when available', async () => {
    const fakeClient = {
      call: vi.fn(async () => ({
        _: 'account.password',
        hasPassword: true,
        hint: 'favorite chika snack',
        newAlgo: { _: 'passwordKdfAlgoUnknown' },
        newSecureAlgo: { _: 'securePasswordKdfAlgoUnknown' },
        secureRandom: new Uint8Array(),
      })),
      checkPassword: vi.fn(),
    } as unknown as TelegramClient

    render(<PasswordStep client={fakeClient} onSuccess={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByText(/Password hint:/i)).toBeInTheDocument()
      expect(screen.getByText(/favorite chika snack/i)).toBeInTheDocument()
    })
  })

  it('refreshes password state and retries once when SRP_ID_INVALID occurs', async () => {
    const user = userEvent.setup()
    const firstPasswordObj = {
      _: 'account.password',
      hasPassword: true,
      srpId: 111,
      newAlgo: { _: 'passwordKdfAlgoUnknown' },
      newSecureAlgo: { _: 'securePasswordKdfAlgoUnknown' },
      secureRandom: new Uint8Array(),
    }
    const freshPasswordObj = { ...firstPasswordObj, srpId: 222 }
    const signedInUser = { id: 42, displayName: 'Chika' } as unknown as User

    const call = vi
      .fn()
      .mockResolvedValueOnce(firstPasswordObj)
      .mockResolvedValueOnce(freshPasswordObj)

    const checkPassword = vi
      .fn()
      .mockRejectedValueOnce(new Error('SRP_ID_INVALID'))
      .mockResolvedValueOnce(signedInUser)

    const onSuccess = vi.fn()
    const fakeClient = { call, checkPassword } as unknown as TelegramClient

    render(<PasswordStep client={fakeClient} onSuccess={onSuccess} />)

    await waitFor(() => {
      expect(call).toHaveBeenCalledTimes(1)
    })

    await user.type(screen.getByPlaceholderText('Enter your password'), 'secret-pw')
    await user.click(screen.getByRole('button', { name: 'Verify password' }))

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(signedInUser)
    })

    expect(call).toHaveBeenCalledTimes(2)
    expect(checkPassword).toHaveBeenNthCalledWith(1, {
      password: 'secret-pw',
      passwordObj: firstPasswordObj,
    })
    expect(checkPassword).toHaveBeenNthCalledWith(2, {
      password: 'secret-pw',
      passwordObj: freshPasswordObj,
    })
  })
})
