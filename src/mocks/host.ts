/**
 * Sala simulada no navegador, para o app rodar inteiro sem servidor.
 * Faz o papel do Durable Object: recebe os eventos, aplica as mesmas regras
 * de `shared/room.ts` e devolve o estado.
 *
 * O estado mora no localStorage, então duas abas do mesmo navegador veem a
 * mesma sala: cada aba reage ao evento `storage` das outras.
 */
import {
  CLOSE_KICKED,
  CLOSE_LEFT,
  CLOSE_REJECTED,
  MAX_ROOM_NAME_LENGTH,
  PING,
  PONG,
  toRhythmId,
  type ClientMessage,
  type RhythmId,
  type ServerMessage,
} from '@shared/protocol'
import { isValidSlug, namedCandidates, roomCandidates, type NameLocale } from '@shared/names'
import { toPreview, type RoomPreview } from '@shared/preview'
import {
  apply,
  cleanText,
  createRoom,
  disconnect,
  isExpired,
  join,
  nextDeadline,
  tick,
  type RoomRecord,
} from '@shared/room'

const PREFIX = 'pairmodoro:mock:room:'
const CHANNEL = 'pairmodoro:mock'

/** O pedaço do cliente WebSocket do MSW que o simulador usa. */
export interface MockClient {
  id: string
  send(data: string): void
  close(code?: number, reason?: string): void
}

interface Session {
  client: MockClient
  slug: string
  memberId: string | null
}

interface Relay {
  slug: string
  message: ServerMessage
}

export class MockRoomHost {
  private sessions = new Map<string, Session>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private channel: BroadcastChannel | null = null
  private changeListeners = new Set<(slug: string) => void>()
  private readonly now: () => number
  private readonly storage: Storage

  constructor(options: { storage?: Storage; now?: () => number } = {}) {
    this.storage = options.storage ?? localStorage
    this.now = options.now ?? Date.now
  }

  /** Liga a sincronia entre abas. Só faz sentido no navegador. */
  listen(): void {
    window.addEventListener('storage', (event) => {
      if (!event.key?.startsWith(PREFIX)) return
      this.publish(event.key.slice(PREFIX.length))
      this.schedule()
    })
    // Fechar a aba não dispara o `close` do socket simulado.
    window.addEventListener('pagehide', () => {
      for (const session of this.sessions.values()) this.drop(session)
    })
    this.channel = new BroadcastChannel(CHANNEL)
    this.channel.addEventListener('message', (event: MessageEvent<Relay>) => {
      this.deliver(event.data.slug, event.data.message)
    })
  }

  onChange(listener: (slug: string) => void): () => void {
    this.changeListeners.add(listener)
    return () => this.changeListeners.delete(listener)
  }

  read(slug: string): RoomRecord | null {
    const raw = this.storage.getItem(PREFIX + slug)
    if (!raw) return null
    try {
      const record = JSON.parse(raw) as RoomRecord
      if (isExpired(record, this.now())) {
        this.storage.removeItem(PREFIX + slug)
        return null
      }
      return record
    } catch {
      return null
    }
  }

  /** Grava e avisa quem está conectado nesta aba. As outras abas ficam sabendo pelo `storage`. */
  write(record: RoomRecord): void {
    this.storage.setItem(PREFIX + record.state.slug, JSON.stringify(record))
    this.publish(record.state.slug)
    this.schedule()
  }

  create(input: { rhythm: RhythmId; locale: NameLocale; ownerKey: string; goal?: string; name?: string; habit?: boolean }): {
    slug: string
    name: string
  } | null {
    const name = cleanText(input.name, MAX_ROOM_NAME_LENGTH)
    for (const candidate of name ? namedCandidates(name, input.locale) : roomCandidates(input.locale)) {
      if (this.read(candidate.slug)) continue
      const record = createRoom({
        ...candidate,
        rhythm: input.rhythm,
        ownerKey: input.ownerKey,
        goal: input.goal,
        habit: input.habit,
        locale: input.locale,
        now: this.now(),
      })
      this.write(record)
      return candidate
    }
    return null
  }

  preview(slug: string): RoomPreview | null {
    if (!isValidSlug(slug)) return null
    const record = this.read(slug)
    return record ? toPreview(record.state, this.now()) : null
  }

  connect(client: MockClient, slug: string): void {
    this.sessions.set(client.id, { client, slug, memberId: null })
  }

  receive(clientId: string, data: unknown): void {
    const session = this.sessions.get(clientId)
    if (!session || typeof data !== 'string') return
    if (data === PING) return session.client.send(PONG)

    let event: ClientMessage
    try {
      event = JSON.parse(data) as ClientMessage
    } catch {
      return this.send(session, { type: 'error', code: 'invalid' })
    }
    if (!event || typeof event.type !== 'string') {
      return this.send(session, { type: 'error', code: 'invalid' })
    }
    if (event.type === 'sync') return this.send(session, { type: 'time', t: event.t, now: this.now() })
    // O relato do relógio só serve à medição de uso, que não existe aqui.
    if (event.type === 'clock') return

    const record = this.read(session.slug)
    if (!record) {
      this.send(session, { type: 'rejected', reason: 'not_found' })
      return this.end(session, CLOSE_REJECTED)
    }

    if (event.type === 'hello') {
      const result = join(record, event, this.now())
      if (!result.memberId) {
        this.send(session, { type: 'rejected', reason: result.rejected ?? 'invalid' })
        return this.end(session, CLOSE_REJECTED)
      }
      session.memberId = result.memberId
      return this.write(result.record)
    }

    if (!session.memberId) return this.send(session, { type: 'error', code: 'not_joined' })
    const result = apply(record, session.memberId, event, this.now())
    if (!result.ok) return this.send(session, { type: 'error', code: result.error ?? 'invalid' })

    // Quem saiu por vontade própria não precisa do estado novo.
    const left = result.effects.some(
      (effect) => effect.type === 'removed' && effect.reason === 'left',
    )
    if (left) this.end(session, CLOSE_LEFT)

    this.write(result.record)
    for (const effect of result.effects) {
      if (effect.type !== 'reaction') continue
      const message: ServerMessage = { type: 'reaction', memberId: effect.memberId, emoji: effect.emoji }
      this.deliver(session.slug, message)
      this.channel?.postMessage({ slug: session.slug, message } satisfies Relay)
    }
  }

  /** O socket fechou (aba recarregada, rede caiu): a pessoa fica "sem conexão". */
  close(clientId: string): void {
    const session = this.sessions.get(clientId)
    if (session) this.drop(session)
  }

  /**
   * Aplica uma mudança feita de fora dos sockets: é por aqui que os colegas
   * simulados entram, escrevem e pedem pausa.
   */
  mutate(slug: string, change: (record: RoomRecord, now: number) => RoomRecord): void {
    const record = this.read(slug)
    if (!record) return
    const next = change(record, this.now())
    if (next !== record) this.write(next)
  }

  /** Salas com alguém conectado nesta aba. */
  activeSlugs(): string[] {
    const slugs = new Set<string>()
    for (const session of this.sessions.values()) {
      if (session.memberId) slugs.add(session.slug)
    }
    return [...slugs]
  }

  private drop(session: Session): void {
    this.sessions.delete(session.client.id)
    if (!session.memberId) return
    const stillHere = [...this.sessions.values()].some(
      (other) => other.slug === session.slug && other.memberId === session.memberId,
    )
    if (stillHere) return
    const record = this.read(session.slug)
    if (record) this.write(disconnect(record, session.memberId, this.now()))
  }

  private end(session: Session, code: number): void {
    this.sessions.delete(session.client.id)
    session.client.close(code)
  }

  private send(session: Session, message: ServerMessage): void {
    session.client.send(JSON.stringify(message))
  }

  private deliver(slug: string, message: ServerMessage): void {
    for (const session of this.sessions.values()) {
      if (session.slug === slug && session.memberId) this.send(session, message)
    }
  }

  private publish(slug: string): void {
    const record = this.read(slug)
    const now = this.now()
    for (const session of [...this.sessions.values()]) {
      if (session.slug !== slug || !session.memberId) continue
      const you = session.memberId
      if (!record || !record.state.members.some((member) => member.id === you)) {
        // Sumiu da sala sem ter pedido para sair: foi removida pela admin.
        this.send(session, { type: 'rejected', reason: record ? 'kicked' : 'not_found' })
        this.end(session, record ? CLOSE_KICKED : CLOSE_REJECTED)
        continue
      }
      this.send(session, { type: 'state', state: record.state, you, now })
    }
    for (const listener of this.changeListeners) listener(slug)
  }

  /** Faz o papel do alarme do Durable Object: acorda no próximo prazo. */
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const deadlines = this.activeSlugs()
      .map((slug) => this.read(slug))
      .filter((record): record is RoomRecord => record !== null)
      .map(nextDeadline)
    if (deadlines.length === 0) return
    const wait = Math.max(0, Math.min(...deadlines) - this.now())
    // setTimeout estoura acima de ~24 dias; nenhum prazo real chega perto.
    this.timer = setTimeout(() => this.wake(), Math.min(wait, 60 * 60 * 1000))
  }

  private wake(): void {
    this.timer = null
    for (const slug of this.activeSlugs()) {
      const record = this.read(slug)
      if (!record) continue
      const result = tick(record, this.now())
      if (result.changed) this.write(result.record)
    }
    this.schedule()
  }
}

/** Ritmo que o servidor aceitaria, já com os nomes antigos traduzidos. */
export function parseRhythm(rhythm: unknown): RhythmId | null {
  return toRhythmId(rhythm)
}
