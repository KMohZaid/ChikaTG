import type { TelegramClient } from '@mtcute/web'
import { render, screen, waitFor } from '@testing-library/react'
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
})
