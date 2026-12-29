import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RHYTHMS, type ServerMessage } from '@shared/protocol'
import type { SocketLike } from '../room/connection'
import { dayKey } from '../room/habits'
import { loadHistory } from '../room/history'
import { setRoomPref } from '../room/prefs'
import { playCue } from '../room/sound'
import { renderApp } from '../test/render'
import { Scenario } from '../test/scenario'
import { ConnectedRoom, type DemoMode } from './RoomRoute'

vi.mock('../room/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../room/sound')>()),
  playCue: vi.fn(),
}))

type Listener = (event: { data: unknown; code: number }) => void

/** Conexão de mentira: o teste faz o papel da sala e decide quando cada mensagem chega. */
class Wire implements SocketLike {
  readyState = 0
  sent: string[] = []
  private listeners: Record<string, Listener[]> = { open: [], message: [], close: [] }

  addEventListener(type: 'open' | 'message' | 'close', listener: Listener): void {
    this.listeners[type].push(listener)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.readyState = 3
  }

  open(): void {
    this.readyState = 1
    for (const listener of this.listeners.open) listener({ data: null, code: 0 })
  }

  deliver(message: ServerMessage): void {
    for (const listener of this.listeners.message) listener({ data: JSON.stringify(message), code: 0 })
  }

  /** Responde a todos os acertos de relógio pendentes, sem latência. */
  answerSyncs(): void {
    for (let answered = 0; answered < 10; answered += 1) {
      const pending = this.sent
        .filter((data) => data.startsWith('{'))
        .map((data) => JSON.parse(data) as { type: string; t?: number })
        .filter((message) => message.type === 'sync')
      const next = pending[answered]
      if (!next) return
      this.deliver({ type: 'time', t: next.t!, now: Date.now() })
    }
  }
}

/** Foco com 5 s para acabar. */
const LEFT_MS = 5000

/**
 * Entra na sala com o foco perto do fim. Com `real`, a sala é uma de verdade (o WebSocket do
 * navegador é que é de mentira); sem, é a demonstração, que não guarda nada no aparelho.
 */
function enterRoom(options: { real?: boolean } = {}) {
  const scenario = new Scenario().focus(RHYTHMS.long.focusMs - LEFT_MS)
  vi.setSystemTime(scenario.now)
  const wire = new Wire()
  const demo: DemoMode = { openSocket: () => wire, shareUrl: 'https://pairmodoro.com/r/x', banner: null, extras: () => ({}) }
  if (options.real) {
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor() {
          return wire
        }
      },
    )
  }
  renderApp(
    <ConnectedRoom
      slug={scenario.state.slug}
      profile={{ name: 'Ana', color: 'tomato' }}
      onClosed={vi.fn()}
      demo={options.real ? undefined : demo}
    />,
  )
  const state = () => ({ type: 'state', state: scenario.state, you: scenario.id('Ana'), now: Date.now() }) as const
  act(() => {
    wire.open()
    wire.deliver(state())
    wire.answerSyncs()
  })
  return { scenario, wire, state }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] })
  vi.mocked(playCue).mockClear()
  // A virada de fase volta a página ao topo, e o jsdom não implementa a rolagem.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('som da virada', () => {
  it('toca na hora marcada, antes de o estado novo chegar, e não repete com a confirmação', () => {
    const { scenario, wire, state } = enterRoom()
    act(() => {
      vi.advanceTimersByTime(LEFT_MS - 10)
    })
    expect(playCue).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(20)
    })
    expect(vi.mocked(playCue).mock.calls).toEqual([['break']])

    // A confirmação do servidor chega 300 ms depois, como num 4G ruim.
    act(() => {
      vi.advanceTimersByTime(300)
      scenario.wait(LEFT_MS)
      wire.deliver(state())
    })
    expect(vi.mocked(playCue).mock.calls).toEqual([['break']])
  })

  it('toca uma vez só quando o servidor confirma antes', () => {
    const { scenario, wire, state } = enterRoom()
    act(() => {
      vi.advanceTimersByTime(LEFT_MS - 100)
      scenario.wait(LEFT_MS)
      wire.deliver(state())
    })
    expect(vi.mocked(playCue).mock.calls).toEqual([['break']])
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(vi.mocked(playCue).mock.calls).toEqual([['break']])
  })

  it('não toca se o foco foi pausado antes do fim', () => {
    const { scenario, wire, state } = enterRoom()
    act(() => {
      vi.advanceTimersByTime(LEFT_MS - 1000)
      scenario.wait(LEFT_MS - 1000).act('Ana', { type: 'pause' })
      wire.deliver(state())
    })
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(playCue).not.toHaveBeenCalled()
  })

  it('toca de novo na virada seguinte, mesmo depois de um som antecipado', () => {
    const { scenario, wire, state } = enterRoom()
    act(() => {
      vi.advanceTimersByTime(LEFT_MS + 300)
      scenario.wait(LEFT_MS)
      wire.deliver(state())
    })
    const breakLeft = scenario.state.phaseEndsAt! - scenario.now
    act(() => {
      vi.advanceTimersByTime(breakLeft + 300)
      scenario.wait(breakLeft)
      wire.deliver(state())
    })
    expect(vi.mocked(playCue).mock.calls).toEqual([['break'], ['focus']])
  })
})

describe('histórico de pomodoros', () => {
  it('o foco que acaba pelo relógio entra no histórico de quem estava na sala', () => {
    const { scenario, wire, state } = enterRoom({ real: true })
    expect(loadHistory().total.count).toBe(0)
    act(() => {
      vi.advanceTimersByTime(LEFT_MS + 300)
      scenario.wait(LEFT_MS)
      wire.deliver(state())
    })
    expect(scenario.state.phase).toBe('break')
    const history = loadHistory()
    expect(history.total).toEqual({ count: 1, ms: RHYTHMS.long.focusMs })
    expect(history.days[dayKey(Date.now())]).toEqual({ count: 1, ms: RHYTHMS.long.focusMs })

    // O mesmo estado de novo (uma reconexão, por exemplo) não conta outra vez.
    act(() => wire.deliver(state()))
    expect(loadHistory().total.count).toBe(1)
  })

  it('a demonstração não entra no histórico', () => {
    const { scenario, wire, state } = enterRoom()
    act(() => {
      vi.advanceTimersByTime(LEFT_MS + 300)
      scenario.wait(LEFT_MS)
      wire.deliver(state())
    })
    expect(scenario.state.phase).toBe('break')
    expect(loadHistory().total.count).toBe(0)
  })
})

describe('preferências de Ajustes na sala', () => {
  /** Um Screen Wake Lock de mentira: guarda as travas que o navegador entregou. */
  function fakeWakeLock() {
    const locks: { released: boolean; release: () => Promise<void> }[] = []
    const request = vi.fn(async () => {
      const lock = {
        released: false,
        release: async () => {
          lock.released = true
        },
      }
      locks.push(lock)
      return lock
    })
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
    return { request, locks }
  }
  /** O que o navegador faz ao fechar a aba: pergunta só se a página segurou o evento. */
  function closeTabAsks(): boolean {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }
  const settle = () => act(async () => {})

  afterEach(() => {
    delete (navigator as { wakeLock?: unknown }).wakeLock
  })

  it('"Manter a tela ligada" segura a tela no foco e na pausa, e solta quando a sessão acaba', async () => {
    setRoomPref('keepAwake', true)
    const { request, locks } = fakeWakeLock()
    const { scenario, wire, state } = enterRoom({ real: true })
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('screen')

    act(() => {
      vi.advanceTimersByTime(LEFT_MS + 300)
      scenario.wait(LEFT_MS)
      wire.deliver(state())
    })
    await settle()
    expect(scenario.state.phase).toBe('break')
    expect(request).toHaveBeenCalledTimes(1)
    expect(locks[0].released).toBe(false)

    act(() => {
      scenario.act('Ana', { type: 'end' })
      wire.deliver(state())
    })
    await settle()
    expect(locks[0].released).toBe(true)
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('com a opção desligada, a sala não pede a tela', async () => {
    const { request } = fakeWakeLock()
    enterRoom({ real: true })
    await settle()
    expect(request).not.toHaveBeenCalled()
  })

  it('"Confirmar antes de sair" faz o navegador perguntar ao fechar a aba, só durante o foco', () => {
    setRoomPref('confirmLeave', true)
    const { scenario, wire, state } = enterRoom({ real: true })
    expect(closeTabAsks()).toBe(true)
    act(() => {
      vi.advanceTimersByTime(LEFT_MS + 300)
      scenario.wait(LEFT_MS)
      wire.deliver(state())
    })
    expect(closeTabAsks()).toBe(false)
  })

  it('com a opção desligada, fechar a aba no foco não pergunta nada', () => {
    enterRoom({ real: true })
    expect(closeTabAsks()).toBe(false)
  })
})
