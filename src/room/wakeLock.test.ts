import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useUnloadWarning } from './unload'
import { useWakeLock, wakeLockSupported } from './wakeLock'

/** A trava de tela que o navegador devolve: só o que o código usa. */
function sentinel() {
  const lock = {
    released: false,
    release: vi.fn(async () => {
      lock.released = true
    }),
  }
  return lock
}

/** Põe um Screen Wake Lock de mentira no navegador do teste e devolve as travas que ele entregou. */
function fakeWakeLock(options: { refuse?: boolean } = {}) {
  const locks: ReturnType<typeof sentinel>[] = []
  const request = vi.fn(async (type: string) => {
    if (options.refuse) throw new DOMException('recusado', 'NotAllowedError')
    expect(type).toBe('screen')
    const lock = sentinel()
    locks.push(lock)
    return lock
  })
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
  return { request, locks }
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('manter a tela ligada', () => {
  afterEach(() => {
    delete (navigator as { wakeLock?: unknown }).wakeLock
    delete (document as { visibilityState?: unknown }).visibilityState
  })

  it('sem suporte no navegador, não faz nada', () => {
    expect(wakeLockSupported()).toBe(false)
    expect(() => renderHook(() => useWakeLock(true))).not.toThrow()
  })

  it('pede a trava enquanto está ativo e solta quando deixa de estar', async () => {
    const { request, locks } = fakeWakeLock()
    expect(wakeLockSupported()).toBe(true)
    const { rerender } = renderHook(({ active }) => useWakeLock(active), { initialProps: { active: false } })
    expect(request).not.toHaveBeenCalled()

    rerender({ active: true })
    await waitFor(() => expect(locks).toHaveLength(1))
    expect(locks[0].released).toBe(false)

    rerender({ active: false })
    await waitFor(() => expect(locks[0].released).toBe(true))
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('solta ao sair da sala', async () => {
    const { locks } = fakeWakeLock()
    const { unmount } = renderHook(() => useWakeLock(true))
    await waitFor(() => expect(locks).toHaveLength(1))
    unmount()
    expect(locks[0].release).toHaveBeenCalledTimes(1)
  })

  it('o navegador solta a trava com a página fora de vista: na volta, pede de novo', async () => {
    const { request, locks } = fakeWakeLock()
    renderHook(() => useWakeLock(true))
    await waitFor(() => expect(locks).toHaveLength(1))

    // Com a trava ainda de pé, voltar à aba não pede outra.
    setVisibility('visible')
    expect(request).toHaveBeenCalledTimes(1)

    locks[0].released = true
    setVisibility('hidden')
    expect(request).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await waitFor(() => expect(locks).toHaveLength(2))
    expect(locks[1].released).toBe(false)
  })

  it('com a página fora de vista, espera ela voltar para pedir', async () => {
    const { request, locks } = fakeWakeLock()
    setVisibility('hidden')
    renderHook(() => useWakeLock(true))
    expect(request).not.toHaveBeenCalled()
    setVisibility('visible')
    await waitFor(() => expect(locks).toHaveLength(1))
  })

  it('pedido recusado pelo navegador não quebra a sala', async () => {
    const { request } = fakeWakeLock({ refuse: true })
    const { unmount } = renderHook(() => useWakeLock(true))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    expect(() => unmount()).not.toThrow()
  })

  it('se a sala fechar com o pedido no ar, a trava que chegar é solta', async () => {
    const lock = sentinel()
    let deliver: (value: typeof lock) => void = () => {}
    const request = vi.fn(() => new Promise<typeof lock>((resolve) => (deliver = resolve)))
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
    const { unmount } = renderHook(() => useWakeLock(true))
    expect(request).toHaveBeenCalledTimes(1)
    unmount()
    deliver(lock)
    await waitFor(() => expect(lock.release).toHaveBeenCalledTimes(1))
  })
})

describe('perguntar antes de fechar a aba', () => {
  /** O que o navegador faz ao fechar a aba: pergunta só se alguém segurou o evento. */
  function closeTab(): boolean {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('só segura a saída enquanto está ativo', () => {
    const { rerender, unmount } = renderHook(({ active }) => useUnloadWarning(active), { initialProps: { active: false } })
    expect(closeTab()).toBe(false)
    rerender({ active: true })
    expect(closeTab()).toBe(true)
    rerender({ active: false })
    expect(closeTab()).toBe(false)
    rerender({ active: true })
    unmount()
    expect(closeTab()).toBe(false)
  })
})
