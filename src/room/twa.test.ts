import { afterEach, describe, expect, it, vi } from 'vitest'
import { listenForApp, receivePort, resetApp, tellApp } from './twa'

const HOST = 'pairmodoro.com'
/** Como o Chrome 133 apresenta o app, conferido no emulador do Android 16. */
const APP = 'android-app://pairmodoro.com/com.pairmodoro'

function fakePort() {
  const sent: unknown[] = []
  return { sent, postMessage: vi.fn((data: unknown) => sent.push(JSON.parse(String(data)))) }
}

function fromApp(port: ReturnType<typeof fakePort>, origin = APP) {
  return { origin, ports: [port] as unknown as readonly MessagePort[] }
}

afterEach(() => {
  resetApp()
})

describe('aviso ao app Android', () => {
  it('não manda nada fora do app, mas guarda a sala para quando ele chegar', () => {
    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })
    const port = fakePort()
    expect(receivePort(fromApp(port), HOST)).toBe(true)
    expect(port.sent).toEqual([{ type: 'room', slug: 'lontra-calma-k7m2xq' }])
  })

  it('conta cada sala nova e a saída pela mesma porta, como texto JSON', () => {
    const port = fakePort()
    receivePort(fromApp(port), HOST)
    expect(port.sent).toEqual([])

    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })
    tellApp({ type: 'left', slug: 'lontra-calma-k7m2xq' })
    expect(port.postMessage.mock.calls[0][0]).toBe('{"type":"room","slug":"lontra-calma-k7m2xq"}')
    expect(port.sent).toEqual([
      { type: 'room', slug: 'lontra-calma-k7m2xq' },
      { type: 'left', slug: 'lontra-calma-k7m2xq' },
    ])
  })

  it('ignora mensagem de outra origem ou sem porta', () => {
    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })
    const stranger = fakePort()
    for (const origin of [
      'https://outro-site.example',
      'https://pairmodoro.com',
      'android-app://pairmodoro.com/com.outro.app',
      'android-app://outro-site.example/com.pairmodoro',
    ]) {
      expect(receivePort(fromApp(stranger, origin), HOST)).toBe(false)
    }
    expect(receivePort({ origin: APP, ports: [] }, HOST)).toBe(false)

    tellApp({ type: 'room', slug: 'garca-tranquila-p3n8wd' })
    expect(stranger.sent).toEqual([])
  })

  it('troca de porta quando o app abre um canal novo e repete o último aviso nele', () => {
    const first = fakePort()
    receivePort(fromApp(first), HOST)
    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })

    const second = fakePort()
    receivePort(fromApp(second), HOST)
    tellApp({ type: 'room', slug: 'garca-tranquila-p3n8wd' })

    expect(first.sent).toEqual([{ type: 'room', slug: 'lontra-calma-k7m2xq' }])
    expect(second.sent).toEqual([
      { type: 'room', slug: 'lontra-calma-k7m2xq' },
      { type: 'room', slug: 'garca-tranquila-p3n8wd' },
    ])
  })

  it('segue funcionando quando o app fecha o canal', () => {
    const closed = { postMessage: vi.fn(() => { throw new Error('closed') }) }
    receivePort({ origin: APP, ports: [closed] as unknown as readonly MessagePort[] }, HOST)
    expect(() => tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })).not.toThrow()
  })

  it('ouve as mensagens da janela vindas do app', () => {
    const stop = listenForApp(window)
    const port = fakePort()
    const message = Object.assign(new Event('message'), { origin: `android-app://${window.location.host}/com.pairmodoro`, ports: [port] })
    window.dispatchEvent(message)
    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })
    expect(port.sent).toEqual([{ type: 'room', slug: 'lontra-calma-k7m2xq' }])

    stop()
    const later = fakePort()
    window.dispatchEvent(Object.assign(new Event('message'), { origin: `android-app://${window.location.host}/com.pairmodoro`, ports: [later] }))
    tellApp({ type: 'room', slug: 'garca-tranquila-p3n8wd' })
    expect(later.sent).toEqual([])
  })
})
