import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOSE_KICKED, PING, PONG } from '@shared/protocol'
import { Scenario } from '../test/scenario'
import { ServerClock } from './clock'
import { RoomConnection } from './connection'

/** WebSocket de mentira: o teste faz o papel do servidor. */
class FakeSocket extends EventTarget {
  static readonly OPEN = 1
  static all: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  closedWith: number | null = null
  readonly url: string

  constructor(url: string) {
    super()
    this.url = url
    FakeSocket.all.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close(code = 1000) {
    if (this.readyState === 3) return
    this.readyState = 3
    this.closedWith = code
    this.dispatchEvent(Object.assign(new Event('close'), { code }))
  }

  open() {
    this.readyState = 1
    this.dispatchEvent(new Event('open'))
  }

  receive(data: unknown) {
    const text = typeof data === 'string' ? data : JSON.stringify(data)
    this.dispatchEvent(Object.assign(new Event('message'), { data: text }))
  }

  /** Mensagens enviadas, sem os pings e os acertos e relatos de relógio. */
  get events() {
    return this.parsed.filter((message) => message.type !== 'sync' && message.type !== 'clock')
  }

  /** Relatos do relógio enviados para a medição de uso. */
  get reports() {
    return this.parsed.filter((message) => message.type === 'clock')
  }

  /** Pedidos de acerto de relógio enviados. */
  get syncs() {
    return this.parsed.filter((message) => message.type === 'sync') as { type: 'sync'; t: number }[]
  }

  private get parsed() {
    return this.sent.filter((data) => data !== PING).map((data) => JSON.parse(data) as { type: string })
  }
}

const latest = () => FakeSocket.all.at(-1)!

function start(options: { roomExists?: boolean; clock?: ServerClock; pingMs?: number } = {}) {
  const scenario = new Scenario().focus()
  const connection = new RoomConnection({
    slug: 'lontra-calma-k7m2xq',
    key: 'key-ana',
    name: 'Ana',
    color: 'tomato',
    socketUrl: (slug) => `ws://teste/api/rooms/${slug}/ws`,
    roomExists: async () => options.roomExists ?? true,
    pingMs: options.pingMs ?? 1000,
    retryMs: [100, 200],
    clock: options.clock,
  })
  const greet = () =>
    latest().receive({ type: 'state', state: scenario.state, you: scenario.id('Ana'), now: Date.now() + 5000 })
  return { connection, scenario, greet }
}

beforeEach(() => {
  FakeSocket.all = []
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('conexão com a sala', () => {
  it('se apresenta ao abrir e guarda o estado que chega', () => {
    const { connection, scenario, greet } = start()
    connection.connect()
    expect(latest().url).toBe('ws://teste/api/rooms/lontra-calma-k7m2xq/ws')
    expect(connection.getSnapshot().status).toBe('connecting')

    latest().open()
    expect(latest().events).toEqual([{ type: 'hello', key: 'key-ana', name: 'Ana', color: 'tomato' }])

    greet()
    expect(connection.getSnapshot()).toMatchObject({
      status: 'open',
      you: scenario.id('Ana'),
      closedReason: null,
    })
    // Sem resposta ao acerto de relógio, vale a hora que veio com o estado.
    expect(Math.abs(connection.clock.now() - (Date.now() + 5000))).toBeLessThan(5)
    expect(connection.getSnapshot().state?.phase).toBe('focus')
  })

  it('avisa quem está ouvindo a cada mudança', () => {
    const { connection, greet } = start()
    const listener = vi.fn()
    const stop = connection.subscribe(listener)
    connection.connect()
    latest().open()
    greet()
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    greet()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('guarda o erro da sala e limpa na próxima ação', () => {
    const { connection, greet } = start()
    connection.connect()
    latest().open()
    greet()
    latest().receive({ type: 'error', code: 'not_allowed' })
    expect(connection.getSnapshot().lastError).toBe('not_allowed')
    connection.send({ type: 'toggle_done' })
    expect(connection.getSnapshot().lastError).toBeNull()
    expect(latest().events.at(-1)).toEqual({ type: 'toggle_done' })
  })

  it('não manda nada enquanto o socket não abriu', () => {
    const { connection } = start()
    connection.connect()
    connection.send({ type: 'start' })
    expect(latest().sent).toEqual([])
  })

  it('repassa as reações', () => {
    const { connection, greet } = start()
    const onReaction = vi.fn()
    connection.onReaction(onReaction)
    connection.connect()
    latest().open()
    greet()
    latest().receive({ type: 'reaction', memberId: 'm2', emoji: 'coffee' })
    expect(onReaction).toHaveBeenCalledWith({ memberId: 'm2', emoji: 'coffee' })
  })

  it('reconecta sozinha quando a rede cai, com o estado antigo na tela', async () => {
    const { connection, greet } = start()
    connection.connect()
    latest().open()
    greet()
    latest().close(1006)
    expect(connection.getSnapshot().status).toBe('reconnecting')
    expect(connection.getSnapshot().state).not.toBeNull()

    await vi.advanceTimersByTimeAsync(100)
    expect(FakeSocket.all).toHaveLength(2)
    latest().open()
    greet()
    expect(connection.getSnapshot().status).toBe('open')
  })

  it('espera mais a cada tentativa', async () => {
    const { connection } = start()
    connection.connect()
    latest().close(1006)
    await vi.advanceTimersByTimeAsync(100)
    expect(FakeSocket.all).toHaveLength(2)
    latest().close(1006)
    await vi.advanceTimersByTimeAsync(100)
    expect(FakeSocket.all).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(100)
    expect(FakeSocket.all).toHaveLength(3)
  })

  it('desiste quando a sala não existe mais', async () => {
    const { connection } = start({ roomExists: false })
    connection.connect()
    latest().close(1006)
    await vi.advanceTimersByTimeAsync(100)
    expect(connection.getSnapshot()).toMatchObject({ status: 'closed', closedReason: 'not_found' })
    expect(FakeSocket.all).toHaveLength(1)
  })

  it('derruba a conexão que parou de responder ao ping', async () => {
    const { connection, greet } = start()
    connection.connect()
    latest().open()
    greet()
    const socket = latest()

    await vi.advanceTimersByTimeAsync(1000)
    expect(socket.sent.at(-1)).toBe(PING)
    socket.receive(PONG)
    await vi.advanceTimersByTimeAsync(1000)
    expect(socket.closedWith).toBeNull()

    // Desta vez ninguém responde.
    await vi.advanceTimersByTimeAsync(1000)
    expect(socket.closedWith).toBe(4000)
    expect(connection.getSnapshot().status).toBe('reconnecting')
  })

  it('não tenta voltar depois de ser removida ou recusada', async () => {
    const kicked = start()
    kicked.connection.connect()
    latest().open()
    latest().close(CLOSE_KICKED)
    expect(kicked.connection.getSnapshot()).toMatchObject({ status: 'closed', closedReason: 'kicked' })

    const full = start()
    full.connection.connect()
    latest().open()
    latest().receive({ type: 'rejected', reason: 'full' })
    expect(full.connection.getSnapshot()).toMatchObject({ status: 'closed', closedReason: 'full' })

    const sockets = FakeSocket.all.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeSocket.all).toHaveLength(sockets)
  })

  it('sair avisa a sala, passa o controle e fecha', () => {
    const { connection, greet } = start()
    connection.connect()
    latest().open()
    greet()
    connection.leave('m3')
    expect(latest().events.at(-1)).toEqual({ type: 'leave', successorId: 'm3' })
    expect(latest().closedWith).toBe(1000)
    expect(connection.getSnapshot()).toMatchObject({ status: 'closed', closedReason: 'left' })
  })

  it('fechar a tela desliga sem sair da sala, e dá para religar', async () => {
    const { connection, greet } = start()
    connection.connect()
    latest().open()
    greet()
    connection.dispose()
    expect(latest().closedWith).toBe(1000)
    expect(latest().events).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeSocket.all).toHaveLength(1)

    connection.connect()
    expect(FakeSocket.all).toHaveLength(2)
  })
})

/** Diferença real entre o relógio do servidor e o local nos testes do acerto. */
const BASE = 1_766_000_000_000

describe('acerto do relógio', () => {
  function timed(options: { pingMs?: number } = {}) {
    let local = 10_000
    /** Diferença real agora: cresce quando o relógio local para e o servidor segue. */
    let base = BASE
    const clock = new ServerClock(() => local)
    const room = start({ clock, ...options })
    return {
      ...room,
      clock,
      walk(ms: number) {
        local += ms
      },
      /** O computador dorme: o servidor anda `ms`, o relógio local fica parado. */
      sleep(ms: number) {
        base += ms
      },
      /** Responde ao último `sync` com `up` ms de ida e `down` ms de volta. */
      answer(up: number, down: number, t = latest().syncs.at(-1)!.t) {
        local += up
        const now = local + base
        local += down
        latest().receive({ type: 'time', t, now })
      },
      /** Um estado que levou `latency` ms para chegar, com a hora do servidor de quando saiu. */
      state(latency: number) {
        const now = local + base
        local += latency
        latest().receive({ type: 'state', state: room.scenario.state, you: room.scenario.id('Ana'), now })
      },
      error() {
        return clock.now() - (local + base)
      },
    }
  }

  it('mede a ida e volta ao abrir e fica com a amostra mais rápida', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    // O hello vai primeiro; o acerto não espera a entrada na sala.
    expect(latest().events).toEqual([{ type: 'hello', key: 'key-ana', name: 'Ana', color: 'tomato' }])
    expect(latest().syncs).toHaveLength(1)

    // O estado chega antes das respostas, 250 ms atrasado: por ora o relógio fica atrás.
    t.state(250)
    expect(t.error()).toBe(-250)

    // Cada resposta pede a próxima amostra, até quatro.
    t.answer(400, 100)
    t.answer(30, 30)
    t.answer(200, 20)
    t.answer(90, 90)
    expect(latest().syncs).toHaveLength(4)
    expect(t.error()).toBe(0)
    expect(t.clock.uncertainty).toBe(30)
  })

  it('estados que chegam depois não mexem mais na diferença', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)
    for (const latency of [40, 300, 900]) {
      t.state(latency)
      expect(t.error()).toBe(0)
    }
    expect(latest().syncs).toHaveLength(4)
  })

  it('ignora resposta de uma rodada anterior', async () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    const old = latest().syncs[0].t
    latest().close(1006)
    await vi.advanceTimersByTimeAsync(100)
    t.walk(100)
    latest().open()
    expect(latest().syncs).toHaveLength(1)

    // A resposta ao pedido do socket anterior chega agora: não vale.
    t.answer(10, 10, old)
    expect(t.clock.uncertainty).toBeNull()
    expect(latest().syncs).toHaveLength(1)
  })

  it('a aba que volta depois de 2 minutos escondida mede de novo', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)

    t.connection.visibility(false, 1_000_000)
    t.connection.visibility(true, 1_000_000 + 2 * 60_000)
    expect(latest().syncs).toHaveLength(5)
  })

  it('quem só alterna de janela não gasta mensagens', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)

    // Sessenta trocas de 20 s escondida: nenhuma medição a mais.
    let wall = 1_000_000
    for (let i = 0; i < 60; i += 1) {
      t.connection.visibility(false, wall)
      wall += 20_000
      t.connection.visibility(true, wall)
      wall += 10_000
    }
    expect(latest().syncs).toHaveLength(4)
  })

  it('conta o tempo escondida pelo relógio do sistema, que anda com o computador dormindo', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)

    // O relógio local não andou nada (`t.walk` não foi chamado), mas o do sistema andou 1 hora.
    t.connection.visibility(false, 1_000_000)
    t.connection.visibility(true, 1_000_000 + 60 * 60_000)
    expect(latest().syncs).toHaveLength(5)
  })

  it('percebe o relógio local parado (computador dormindo) e mede de novo na hora', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)

    // O notebook dormiu dez minutos: o servidor andou, o relógio local não.
    t.sleep(10 * 60_000)
    expect(t.error()).toBe(-600_000)
    t.state(80)
    expect(latest().syncs).toHaveLength(5)
    expect(t.error()).toBe(-80)

    for (let i = 0; i < 4; i += 1) t.answer(50, 50)
    expect(t.error()).toBe(0)
  })

  it('mede de novo a cada 30 minutos', async () => {
    const t = timed({ pingMs: 2 * 60 * 60_000 })
    t.connection.connect()
    latest().open()
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)
    await vi.advanceTimersByTimeAsync(30 * 60_000 - 1)
    expect(latest().syncs).toHaveLength(4)
    await vi.advanceTimersByTimeAsync(1)
    expect(latest().syncs).toHaveLength(5)
  })

  it('ao fim de cada rodada, conta à sala a ida e volta e o atraso da conta antiga', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    t.state(250)
    t.answer(400, 100)
    t.answer(30, 30)
    expect(latest().reports).toEqual([])
    t.answer(200, 20)
    t.answer(90, 90)
    // A ida e volta mais rápida foi de 60 ms; o estado chegou 250 ms depois de sair.
    expect(latest().reports).toEqual([{ type: 'clock', rtt: 60, lag: 250 }])
  })

  it('o atraso relatado é a mediana dos estados desde o último relato', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)
    for (const latency of [100, 900, 200]) t.state(latency)
    t.connection.visibility(false, 0)
    t.connection.visibility(true, 3 * 60_000)
    for (let i = 0; i < 4; i += 1) t.answer(40, 40)
    expect(latest().reports).toEqual([{ type: 'clock', rtt: 100 }, { type: 'clock', rtt: 80, lag: 200 }])
  })

  it('sem estado novo, repete o último atraso', () => {
    const t = timed()
    t.connection.connect()
    latest().open()
    t.state(120)
    for (let i = 0; i < 4; i += 1) t.answer(50, 50)
    t.connection.visibility(false, 0)
    t.connection.visibility(true, 3 * 60_000)
    for (let i = 0; i < 4; i += 1) t.answer(30, 30)
    expect(latest().reports).toEqual([
      { type: 'clock', rtt: 100, lag: 120 },
      { type: 'clock', rtt: 60, lag: 120 },
    ])
  })

  it('para de medir quando a conexão fecha', async () => {
    const t = timed({ pingMs: 60 * 60_000 })
    t.connection.connect()
    latest().open()
    t.connection.dispose()
    const sent = latest().sent.length
    await vi.advanceTimersByTimeAsync(30 * 60_000)
    expect(latest().sent).toHaveLength(sent)
  })
})
