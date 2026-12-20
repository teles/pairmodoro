import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Phase } from '@shared/protocol'
import { useScrollTopOnPhaseChange } from './hooks'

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
