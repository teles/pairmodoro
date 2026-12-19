import { afterEach, describe, expect, it, vi } from 'vitest'
import { reloadOnce, STYLE_MARKER, watchStaleAssets } from './recover'

let stop: () => void = () => {}

afterEach(() => {
  stop()
  sessionStorage.clear()
  document.head.innerHTML = ''
  document.documentElement.style.removeProperty(STYLE_MARKER)
  vi.useRealTimers()
})

describe('página antiga depois de uma publicação', () => {
  it('recarrega uma vez só: uma segunda falha logo em seguida não vira laço', () => {
    const reload = vi.fn()
    expect(reloadOnce(reload, 1_000_000)).toBe(true)
    expect(reloadOnce(reload, 1_010_000)).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    // Passado um minuto, uma falha nova pode recarregar de novo.
    expect(reloadOnce(reload, 1_070_000)).toBe(true)
  })

  it('o estilo que não carregou faz recarregar', () => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    document.head.append(link)
    const reload = vi.fn()
    stop = watchStaleAssets(reload)
    link.dispatchEvent(new Event('error'))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('estilo que não chegou, mesmo sem aviso de erro, faz recarregar depois da espera', () => {
    vi.useFakeTimers()
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    document.head.append(link)
    const reload = vi.fn()
    stop = watchStaleAssets(reload)
    expect(reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(3000)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('estilo que só demora não recarrega', () => {
    vi.useFakeTimers()
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    document.head.append(link)
    const reload = vi.fn()
    stop = watchStaleAssets(reload)
    document.documentElement.style.setProperty(STYLE_MARKER, '1')
    link.dispatchEvent(new Event('load'))
    vi.advanceTimersByTime(10_000)
    expect(reload).not.toHaveBeenCalled()
  })

  it('pedaço de código que sumiu faz recarregar, sem o erro aparecer', () => {
    const reload = vi.fn()
    stop = watchStaleAssets(reload)
    const event = new Event('vite:preloadError', { cancelable: true })
    window.dispatchEvent(event)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })
})
