import { tl } from '@mtcute/web'
import { describe, expect, it } from 'vitest'
import { withFloodWaitRetry } from './flood-wait'

describe('withFloodWaitRetry', () => {
  it('ticks down FLOOD_WAIT seconds to 0 and automatically retries', async () => {
    let attempts = 0
    const ticks: number[] = []

    const result = await withFloodWaitRetry(
      async () => {
        attempts++
        if (attempts === 1) {
          throw new tl.RpcError(420, 'FLOOD_WAIT_3' as never)
        }
        return 'ok'
      },
      {
        onFloodWait: (s) => ticks.push(s),
        sleep: async () => {},
      },
    )

    expect(result).toBe('ok')
    expect(attempts).toBe(2)
    expect(ticks).toEqual([3, 2, 1, 0])
  })

  it('aborts cleanly if signal is cancelled during countdown', async () => {
    const controller = new AbortController()
    const ticks: number[] = []

    await expect(
      withFloodWaitRetry(
        async () => {
          throw new tl.RpcError(420, 'FLOOD_WAIT_10' as never)
        },
        {
          signal: controller.signal,
          onFloodWait: (s) => {
            ticks.push(s)
            if (s === 9) {
              controller.abort()
            }
          },
          sleep: async (_ms, signal) => {
            if (signal?.aborted) {
              throw new DOMException('Aborted', 'AbortError')
            }
          },
        },
      ),
    ).rejects.toThrow(/Aborted/i)

    expect(ticks).toContain(10)
    expect(ticks).toContain(9)
  })
})
