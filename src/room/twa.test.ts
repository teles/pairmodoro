import { afterEach, describe, expect, it, vi } from 'vitest'
import { listenForApp, receivePort, resetApp, tellApp } from './twa'

const SITE = 'https://pairmodoro.com'

function fakePort() {
  const sent: unknown[] = []
  return { sent, postMessage: vi.fn((data: unknown) => sent.push(JSON.parse(String(data)))) }
}

function fromApp(port: ReturnType<typeof fakePort>, origin = SITE) {
  return { origin, ports: [port] as unknown as readonly MessagePort[] }
}

afterEach(() => {
  resetApp()
})

describe('aviso ao app Android', () => {
  it('não manda nada fora do app, mas guarda a sala para quando ele chegar', () => {
    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })
    const port = fakePort()
    expect(receivePort(fromApp(port), SITE)).toBe(true)
    expect(port.sent).toEqual([{ type: 'room', slug: 'lontra-calma-k7m2xq' }])
  })

  it('conta cada sala nova e a saída pela mesma porta, como texto JSON', () => {
    const port = fakePort()
    receivePort(fromApp(port), SITE)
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
    expect(receivePort(fromApp(stranger, 'https://outro-site.example'), SITE)).toBe(false)
    expect(receivePort({ origin: SITE, ports: [] }, SITE)).toBe(false)

    tellApp({ type: 'room', slug: 'garca-tranquila-p3n8wd' })
    expect(stranger.sent).toEqual([])
  })

  it('troca de porta quando o app abre um canal novo e repete o último aviso nele', () => {
    const first = fakePort()
    receivePort(fromApp(first), SITE)
    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })

    const second = fakePort()
    receivePort(fromApp(second), SITE)
    tellApp({ type: 'room', slug: 'garca-tranquila-p3n8wd' })

    expect(first.sent).toEqual([{ type: 'room', slug: 'lontra-calma-k7m2xq' }])
    expect(second.sent).toEqual([
      { type: 'room', slug: 'lontra-calma-k7m2xq' },
      { type: 'room', slug: 'garca-tranquila-p3n8wd' },
    ])
  })

  it('segue funcionando quando o app fecha o canal', () => {
    const closed = { postMessage: vi.fn(() => { throw new Error('closed') }) }
    receivePort({ origin: SITE, ports: [closed] as unknown as readonly MessagePort[] }, SITE)
    expect(() => tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })).not.toThrow()
  })

  it('ouve as mensagens da janela vindas da origem do próprio site', () => {
    const stop = listenForApp(window)
    const port = fakePort()
    const message = Object.assign(new Event('message'), { origin: window.location.origin, ports: [port] })
    window.dispatchEvent(message)
    tellApp({ type: 'room', slug: 'lontra-calma-k7m2xq' })
    expect(port.sent).toEqual([{ type: 'room', slug: 'lontra-calma-k7m2xq' }])

    stop()
    const later = fakePort()
    window.dispatchEvent(Object.assign(new Event('message'), { origin: window.location.origin, ports: [later] }))
    tellApp({ type: 'room', slug: 'garca-tranquila-p3n8wd' })
    expect(later.sent).toEqual([])
  })
})
