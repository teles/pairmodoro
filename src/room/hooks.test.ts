import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Phase } from '@shared/protocol'
import { ServerClock } from './clock'
import { nextTickIn, useScrollTopOnPhaseChange, useServerNow } from './hooks'
import { formatClock } from './time'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('volta ao topo na virada de fase', () => {
  it('não mexe ao abrir a sala; volta ao topo quando a fase muda', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { rerender } = renderHook(({ phase }) => useScrollTopOnPhaseChange(phase), {
      initialProps: { phase: 'lobby' as Phase },
    })
    expect(scrollTo).not.toHaveBeenCalled()

    rerender({ phase: 'lobby' })
    expect(scrollTo).not.toHaveBeenCalled()

    rerender({ phase: 'focus' })
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)

    rerender({ phase: 'break' })
    expect(scrollTo).toHaveBeenCalledTimes(2)
  })
})

describe('relógio da tela', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('espera até a próxima virada de 250 ms do que falta, com 2 ms de folga', () => {
    expect(nextTickIn(12_345, 250)).toBe(97)
    expect(nextTickIn(12_000, 250)).toBe(2)
    expect(nextTickIn(-100, 250)).toBe(152)
  })

  it('com o fim da fase, o número muda logo depois da virada exata de cada segundo', () => {
    vi.useFakeTimers()
    const clock = new ServerClock(() => Date.now())
    clock.roundTrip(Date.now(), Date.now(), Date.now())
    // Fim da fase num milissegundo qualquer, como acontece de verdade.
    const anchor = Date.now() + 10_123
    const updates: number[] = []
    renderHook(() => {
      const now = useServerNow(clock, 250, anchor)
      updates.push(now)
      return now
    })
    // Um passo por atualização: dentro de um `act` só, o React juntaria todas numa.
    while (Date.now() < anchor - 6000) {
      act(() => {
        vi.advanceTimersToNextTimer()
      })
    }

    const changes = updates.filter(
      (now, index) => index > 0 && formatClock(anchor - now) !== formatClock(anchor - updates[index - 1]),
    )
    expect(changes.length).toBeGreaterThanOrEqual(3)
    for (const now of changes) {
      // Quanto depois da virada exata do segundo o número mudou na tela.
      const late = (((now - anchor) % 1000) + 1000) % 1000
      expect(late).toBeLessThanOrEqual(2)
    }
  })
})
