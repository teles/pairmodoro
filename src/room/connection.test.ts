import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOSE_KICKED, PING, PONG } from '@shared/protocol'
import { Scenario } from '../test/scenario'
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

  /** Mensagens enviadas, sem os pings. */
  get events() {
    return this.sent.filter((data) => data !== PING).map((data) => JSON.parse(data) as unknown)
  }
}

const latest = () => FakeSocket.all.at(-1)!

function start(options: { roomExists?: boolean } = {}) {
  const scenario = new Scenario().focus()
  const connection = new RoomConnection({
    slug: 'lontra-calma-k7m2xq',
    key: 'key-ana',
    name: 'Ana',
    color: 'tomato',
    socketUrl: (slug) => `ws://teste/api/rooms/${slug}/ws`,
    roomExists: async () => options.roomExists ?? true,
    pingMs: 1000,
    retryMs: [100, 200],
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
      clockOffset: 5000,
      closedReason: null,
    })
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
