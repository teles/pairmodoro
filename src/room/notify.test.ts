import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Permission = 'default' | 'granted' | 'denied'

/** Navegador de mentira: Notification com permissão controlada e sem service worker. */
function fakeNotification(permission: Permission, answer: Permission = permission) {
  const shown: { title: string; options: NotificationOptions }[] = []
  class FakeNotification {
    static permission: Permission = permission
    static requestPermission = vi.fn(async () => {
      FakeNotification.permission = answer
      return answer
    })
    onclick: (() => void) | null = null
    constructor(title: string, options: NotificationOptions) {
      shown.push({ title, options })
    }
    close() {}
  }
  vi.stubGlobal('Notification', FakeNotification)
  return { shown, FakeNotification }
}

function setVisibility(state: 'visible' | 'hidden', focused = state === 'visible') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  vi.spyOn(document, 'hasFocus').mockReturnValue(focused)
}

async function load() {
  vi.resetModules()
  return import('./notify')
}

describe('avisos do navegador', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sem suporte no navegador, não oferece nada', async () => {
    vi.stubGlobal('Notification', undefined)
    // `'Notification' in window` continua verdadeiro com undefined: remove de vez.
    delete (window as { Notification?: unknown }).Notification
    const notify = await load()
    expect(notify.notifyStatus()).toBe('unsupported')
  })

  it('liga depois que a pessoa aceita a permissão, e desliga sem perder a permissão', async () => {
    const { FakeNotification } = fakeNotification('default', 'granted')
    const notify = await load()
    expect(notify.notifyStatus()).toBe('off')
    await expect(notify.enableNotify()).resolves.toBe('on')
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(notify.notifyStatus()).toBe('on')
    expect(notify.disableNotify()).toBe('off')
  })

  it('permissão negada fica como bloqueado', async () => {
    fakeNotification('default', 'denied')
    const notify = await load()
    await expect(notify.enableNotify()).resolves.toBe('denied')
    expect(notify.notifyStatus()).toBe('denied')
  })

  it('não avisa com a aba à vista; avisa com ela escondida', async () => {
    const { shown } = fakeNotification('granted')
    localStorage.setItem('pairmodoro:notify', 'on')
    const notify = await load()

    setVisibility('visible')
    await notify.showNotice('Pausa!', 'Lontra Calma: o foco acabou.')
    expect(shown).toHaveLength(0)

    vi.restoreAllMocks()
    setVisibility('hidden')
    await notify.showNotice('Pausa!', 'Lontra Calma: o foco acabou.')
    expect(shown).toEqual([
      { title: 'Pausa!', options: expect.objectContaining({ body: 'Lontra Calma: o foco acabou.', tag: 'pairmodoro-phase' }) },
    ])
  })

  it('avisa também com a aba aberta, mas atrás de outra janela', async () => {
    const { shown } = fakeNotification('granted')
    localStorage.setItem('pairmodoro:notify', 'on')
    const notify = await load()
    setVisibility('visible', false)
    await notify.showNotice('Hora do foco', 'Lontra Calma: começou o foco 2 de 4.')
    expect(shown).toHaveLength(1)
  })

  it('com os avisos desligados, não avisa nem com a aba escondida', async () => {
    const { shown } = fakeNotification('granted')
    const notify = await load()
    setVisibility('hidden')
    await notify.showNotice('Pausa!', '…')
    expect(shown).toHaveLength(0)
  })
})
