import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RHYTHMS, type ServerMessage } from '@shared/protocol'
import type { SocketLike } from '../room/connection'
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

function enterRoom() {
  const scenario = new Scenario().focus(RHYTHMS.long.focusMs - LEFT_MS)
  vi.setSystemTime(scenario.now)
  const wire = new Wire()
  const demo: DemoMode = { openSocket: () => wire, shareUrl: 'https://pairmodoro.com/r/x', banner: null, extras: () => ({}) }
  renderApp(<ConnectedRoom slug={scenario.state.slug} profile={{ name: 'Ana', color: 'tomato' }} onClosed={vi.fn()} demo={demo} />)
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
