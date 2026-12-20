/**
 * A demonstração: uma sala que roda inteira no navegador de quem visita, com as mesmas
 * regras da sala de verdade (`shared/room.ts`) e os três colegas simulados do modo de
 * desenvolvimento. Nada vai para o servidor, nada fica guardado: a sala some com a página.
 */
import type { NameLocale } from '@shared/names'
import type { SocketLike } from '../room/connection'
import { BOT_KEYS, seatBots, stepBots } from '../mocks/bots'
import { MockRoomHost, type MockClient } from '../mocks/host'

const BOT_STEP_MS = 1000
const CONNECTING = 0
const OPEN = 1
const CLOSED = 3

/** Um `Storage` só na memória: a demonstração não deixa rastro no navegador. */
export function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    clear: () => items.clear(),
    getItem: (key: string) => items.get(key) ?? null,
    key: (index: number) => [...items.keys()][index] ?? null,
    removeItem: (key: string) => {
      items.delete(key)
    },
    setItem: (key: string, value: string) => {
      items.set(key, String(value))
    },
  } as Storage
}

type Listeners = {
  open: Set<() => void>
  message: Set<(event: { data: unknown }) => void>
  close: Set<(event: { code: number }) => void>
}

/**
 * O "WebSocket" da demonstração: entrega as mensagens à sala simulada e devolve as dela.
 * Tudo passa por microtarefas, na ordem, como uma conexão de verdade: nada chega antes de
 * quem enviou terminar o que estava fazendo.
 */
export class DemoSocket implements SocketLike {
  readyState = CONNECTING
  private readonly listeners: Listeners = { open: new Set(), message: new Set(), close: new Set() }
  private readonly host: MockRoomHost
  private readonly id: string

  constructor(host: MockRoomHost, slug: string, id: string) {
    this.host = host
    this.id = id
    const client: MockClient = {
      id,
      send: (data) => queueMicrotask(() => this.emit('message', { data })),
      close: (code = 1000) => this.finish(code),
    }
    host.connect(client, slug)
    queueMicrotask(() => {
      if (this.readyState !== CONNECTING) return
      this.readyState = OPEN
      this.emit('open')
    })
  }

  addEventListener(type: 'open', listener: () => void): void
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  addEventListener(type: 'close', listener: (event: { code: number }) => void): void
  addEventListener(type: keyof Listeners, listener: (event: never) => void): void {
    ;(this.listeners[type] as Set<(event: never) => void>).add(listener)
  }

  send(data: string): void {
    if (this.readyState !== OPEN) return
    queueMicrotask(() => this.host.receive(this.id, data))
  }

  close(code = 1000): void {
    if (this.readyState === CLOSED) return
    // Depois do que já foi enviado: um "sair" mandado logo antes ainda chega à sala.
    queueMicrotask(() => this.host.close(this.id))
    this.finish(code)
  }

  private finish(code: number): void {
    if (this.readyState === CLOSED) return
    this.readyState = CLOSED
    queueMicrotask(() => this.emit('close', { code }))
  }

  private emit(type: 'open'): void
  private emit(type: 'message', event: { data: unknown }): void
  private emit(type: 'close', event: { code: number }): void
  private emit(type: keyof Listeners, event?: unknown): void {
    for (const listener of this.listeners[type]) (listener as (event: unknown) => void)(event)
  }
}

export interface DemoSession {
  slug: string
  /** Para `RoomConnection`: cada chamada abre uma conexão nova com a sala simulada. */
  openSocket: (slug: string) => SocketLike
  /** Põe os colegas para agir. Devolve quem para. */
  start(): () => void
}

/**
 * Cria a sala da demonstração, já com os colegas sentados e as tarefas escritas. O
 * primeiro foco começa quando quem visita entra, como nas salas que o MCP cria com
 * "começar ao entrar". Quem visita é a dona da sala: entra com a `ownerKey`.
 */
export function createDemo(input: { locale: NameLocale; ownerKey: string; goal: string }): DemoSession {
  const host = new MockRoomHost({ storage: memoryStorage() })
  const created = host.create({ rhythm: 'demo', locale: input.locale, ownerKey: input.ownerKey, goal: input.goal })
  if (!created) throw new Error('demo room not created')
  const { slug } = created
  host.mutate(slug, (record, now) => {
    const seated = seatBots(record, now, input.locale)
    seated.state.startOnJoin = true
    return seated
  })

  let sockets = 0
  return {
    slug,
    openSocket: () => new DemoSocket(host, slug, `demo-${(sockets += 1)}`),
    start() {
      const memory = { joined: new Set(BOT_KEYS), askedPause: false }
      const id = setInterval(() => {
        host.mutate(slug, (record, now) => {
          // Até quem visita entrar, os colegas esperam: sem gente de verdade na sala, eles sairiam.
          const visitorIn = Object.keys(record.keys).some((key) => !BOT_KEYS.includes(key))
          if (!visitorIn) return record
          return stepBots(record, now, memory, input.locale, { enabled: true, askPause: false })
        })
      }, BOT_STEP_MS)
      return () => clearInterval(id)
    },
  }
}
