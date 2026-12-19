import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { installMode, isIOS, listenForInstall, promptInstall, resetInstall } from './install'

/** O aviso que o Chrome manda quando o site pode ser instalado. */
function fakeInstallPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  })
  window.dispatchEvent(event)
  return event
}

beforeAll(() => listenForInstall())
afterEach(() => {
  resetInstall()
  vi.restoreAllMocks()
})

describe('instalar como app', () => {
  it('sem aviso do navegador e fora do iPhone, não oferece nada', () => {
    expect(installMode()).toBe('none')
  })

  it('com o aviso do navegador, oferece o botão e tira a barrinha do Chrome', () => {
    const event = fakeInstallPrompt()
    expect(event.defaultPrevented).toBe(true)
    expect(installMode()).toBe('prompt')
  })

  it('o botão abre a janela do navegador uma vez só', async () => {
    const event = fakeInstallPrompt('accepted')
    await expect(promptInstall()).resolves.toBe(true)
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(installMode()).toBe('none')
    await expect(promptInstall()).resolves.toBe(false)
  })

  it('depois de instalado, a opção some', () => {
    fakeInstallPrompt()
    window.dispatchEvent(new Event('appinstalled'))
    expect(installMode()).toBe('none')
  })

  it('no iPhone e no iPad, mostra os passos', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15')
    expect(isIOS()).toBe(true)
    expect(installMode()).toBe('ios')
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15')
    // O jsdom não tem tela de toque: o iPad se apresenta como Mac com toque.
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    expect(isIOS()).toBe(true)
    Reflect.deleteProperty(navigator, 'maxTouchPoints')
  })

  it('no Android, antes de o navegador liberar a janela, mostra o caminho pelo menu', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36')
    expect(installMode()).toBe('manual')
    fakeInstallPrompt()
    expect(installMode()).toBe('prompt')
  })

  it('aberto pelo ícone, não oferece de novo', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    expect(installMode()).toBe('none')
    Reflect.deleteProperty(navigator, 'standalone')
  })
})
