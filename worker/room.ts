/**
 * Uma sala = um Durable Object. As regras moram em `shared/room.ts`; aqui ficam
 * só o transporte (WebSocket com hibernação), a gravação e o alarme.
 */
import { DurableObject } from 'cloudflare:workers'
import {
  CLOSE_KICKED,
  CLOSE_LEFT,
  CLOSE_REJECTED,
  MAX_MEMBERS,
  type Origin,
  PING,
  PONG,
  type RejectReason,
  toRhythmId,
  type RhythmId,
  type ServerMessage,
} from '../shared/protocol.ts'
import type { NameLocale } from '../shared/names.ts'
import { toPreview, type RoomPreview } from '../shared/preview.ts'
import {
  apply,
  createRoom,
  disconnect,
  isExpired,
  join,
  nextDeadline,
  tick,
  type Effect,
  type RoomRecord,
} from '../shared/room.ts'
import { fitsInFrame, isRhythmAllowed, parseEvent } from './events.ts'
import { audit, fail } from './http.ts'
import { measure, sendMetrics, withClock, type ClockStats, type Metric } from './metrics.ts'
import { Integrations, type IntegrationKind } from './integrations.ts'

const RECORD_KEY = 'record'

const THROTTLE_WINDOW_MS = 10_000
const THROTTLE_EVENTS = 20
/** Quem insiste muito além do limite perde a conexão: cada quadro recebido conta na cota diária. */
const FLOOD_EVENTS = 100
const CLOSE_POLICY_VIOLATION = 1008

/** Folga para várias abas por pessoa e para quem chega com a sala cheia e precisa ouvir o "não". */
const MAX_SOCKETS = MAX_MEMBERS * 4
const HELLO_TIMEOUT_MS = 10_000
const IDLE_RECHECK_MS = 60 * 60 * 1000

export interface NewRoom {
  slug: string
  name: string
  rhythm: RhythmId
  ownerKey: string
  goal?: string
  /** De onde veio o pedido, para a medição. `habit`: o "Começar" de um hábito; `new`: o endereço /new. */
  source?: 'site' | 'habit' | 'new' | 'mcp' | IntegrationKind
  /** De onde veio a visita que criou a sala, para a medição (só pelo site). */
  origin?: Origin
  /** Quem pediu, para a medição. Sem ela, vale a `ownerKey`. */
  metricKey?: string
  /** O primeiro foco começa quando a primeira pessoa entra (pedido pelo MCP). */
  startOnJoin?: boolean
  /** Idioma de quem criou: decide o idioma da prévia do link. */
  locale?: NameLocale
  /** O nome foi escolhido por quem criou, e não sorteado. Só para a medição. */
  named?: boolean
}

/** O que a prévia do link da sala mostra, e em que idioma. */
export interface RoomCardInfo {
  name: string
  goal: string
  /** Nulo nas salas criadas antes de o idioma ser guardado. */
  locale: NameLocale | null
}

/** O que cada conexão carrega consigo e sobrevive à hibernação. */
interface Session {
  /** `null` até o `hello` ser aceito. */
  memberId: string | null
  since: number
  /** Último relato do relógio deste navegador, para a medição de uso. */
  clock?: ClockStats & { at: number }
}

function sessionOf(ws: WebSocket): Session {
  return (ws.deserializeAttachment() as Session | null) ?? { memberId: null, since: 0 }
}

function send(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message))
  } catch {
    // A conexão já estava fechando: não há para quem entregar.
  }
}

function close(ws: WebSocket, code?: number, reason?: string): void {
  try {
    ws.close(code, reason)
  } catch {
    // Já fechada.
  }
}

function reject(ws: WebSocket, reason: RejectReason): void {
  send(ws, { type: 'rejected', reason })
  close(ws, CLOSE_REJECTED, reason)
}

export class Room extends DurableObject<Env> {
  /** Cópia do que está gravado. `undefined`: ainda não leu. `null`: a sala não existe. */
  private record: RoomRecord | null | undefined = undefined
  /** Alarme que esta instância sabe que está agendado. */
  private alarmAt: number | null = null
  /** Slack e o que vier: a sala só avisa o que mudou, sem saber quem escuta. */
  private readonly integrations: Integrations
  private readonly windows = new WeakMap<WebSocket, { start: number; count: number }>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Quem responde ao `ping` é o runtime: a sala continua dormindo e não gasta cota.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
    this.integrations = new Integrations({ env, storage: ctx.storage.kv, background: (work) => ctx.waitUntil(work) })
  }

  /** Cria a sala neste endereço. Devolve `false` se já existe uma sala viva aqui. */
  async create(input: NewRoom): Promise<boolean> {
    const now = Date.now()
    const existing = this.load()
    if (existing) {
      if (!isExpired(existing, now)) return false
      await this.destroy()
    }
    const record = createRoom({ ...input, habit: input.source === 'habit', now })
    this.store(record, now)
    await this.schedule(record)
    this.report(
      [
        {
          event: 'room_created',
          key: input.metricKey ?? input.ownerKey,
          properties: {
            rhythm: input.rhythm,
            source: input.source ?? 'site',
            has_goal: record.state.goal !== '',
            named: input.named === true,
            ...(input.origin ? { origin: input.origin } : {}),
          },
        },
      ],
      now,
    )
    return true
  }

  /** Um pedido de uma integração, como as rotas do Slack. Quem interpreta é a integração. */
  async integration(kind: IntegrationKind, input: unknown): Promise<unknown> {
    const stored = this.load()
    const record = stored && !isExpired(stored, Date.now()) ? stored : null
    const result = await this.integrations.request(kind, input, record)
    // O pedido pode ter criado um prazo novo, como o aviso de 30 segundos para quem pediu.
    if (record) await this.schedule(record)
    return result
  }

  preview(): RoomPreview | null {
    const now = Date.now()
    const stored = this.load()
    if (!stored || isExpired(stored, now)) return null
    // Só para a vista: se o alarme estiver atrasado, a prévia já mostra a fase certa, e quem
    // ficou "conectado" sem conexão aberta (aviso de fechamento perdido) já aparece fora.
    // Nada é gravado aqui; quem grava a virada e a faxina é o alarme.
    let view = tick(stored, now).record
    for (const memberId of this.ghosts(view)) view = disconnect(view, memberId, now)
    return toPreview(view.state, now)
  }

  /** Nome, meta e idioma para a prévia do link (`room-card.ts`). Não muda nem acorda mais nada. */
  card(): RoomCardInfo | null {
    const stored = this.load()
    if (!stored || isExpired(stored, Date.now())) return null
    return { name: stored.state.name, goal: stored.state.goal, locale: stored.locale ?? null }
  }

  /** Só recebe o upgrade de WebSocket; o Worker já conferiu o cabeçalho. */
  fetch(): Response {
    const now = Date.now()
    const stored = this.load()
    if (!stored || isExpired(stored, now)) return fail(404, 'not_found')

    const hasRoom = this.hasRoomForSocket(now)
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    pair[1].serializeAttachment({ memberId: null, since: now } satisfies Session)
    if (!hasRoom) reject(pair[1], 'full')
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    // Depois de uma recusa ou expulsão, o navegador ainda pode mandar o que estava na fila.
    if (ws.readyState !== WebSocket.OPEN) return
    const now = Date.now()

    const pace = this.pace(ws, now)
    if (pace === 'flood') {
      audit('flood')
      return close(ws, CLOSE_POLICY_VIOLATION, 'too_fast')
    }
    if (pace === 'limited') return send(ws, { type: 'error', code: 'too_fast' })

    const event = typeof message === 'string' && fitsInFrame(message) ? parseEvent(message) : null
    if (!event) return send(ws, { type: 'error', code: 'invalid' })
    // Acerto de relógio: responde já, sem ler nem gravar a sala, para a resposta não esperar
    // a gravação. `now` é a hora em que o pedido chegou.
    if (event.type === 'sync') return send(ws, { type: 'time', t: event.t, now })
    // Relato do relógio: fica com a conexão, sem gravar a sala, até o fim do próximo foco.
    if (event.type === 'clock') {
      const session = sessionOf(ws)
      if (session.memberId === null) return
      const clock = { rtt: event.rtt, ...(event.lag === undefined ? {} : { lag: event.lag }), at: now }
      return ws.serializeAttachment({ ...session, clock } satisfies Session)
    }

    const stored = this.load()
    if (!stored || isExpired(stored, now)) return reject(ws, 'not_found')
    // O alarme pode atrasar: põe as fases em dia antes de julgar o evento.
    const record = tick(stored, now).record
    const session = sessionOf(ws)

    let next = record
    let reply: ServerMessage | null = null
    let effects: Effect[] = []

    if (session.memberId === null) {
      if (event.type !== 'hello') {
        reply = { type: 'error', code: 'not_joined' }
      } else {
        const result = join(record, event, now)
        if (result.memberId === null) {
          reply = { type: 'rejected', reason: result.rejected ?? 'invalid' }
        } else {
          next = result.record
          ws.serializeAttachment({ ...session, memberId: result.memberId } satisfies Session)
        }
      }
    } else if (
      event.type === 'hello' ||
      (event.type === 'set_rhythm' && !isRhythmAllowed(event.rhythm, this.env))
    ) {
      reply = { type: 'error', code: 'invalid' }
    } else {
      const result = apply(record, session.memberId, event, now)
      if (result.ok) {
        next = result.record
        effects = result.effects
      } else {
        reply = { type: 'error', code: result.error ?? 'invalid' }
      }
    }

    const metrics = [...measure(stored, record, 'clock'), ...measure(record, next, 'event')]
    await this.commit(next, now)
    this.report(metrics, now)
    if (reply?.type === 'rejected') reject(ws, reply.reason)
    else if (reply) send(ws, reply)
    for (const effect of effects) this.perform(next, effect)
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // A documentação pede a resposta ao Close nas conexões com hibernação. Os códigos
    // reservados não podem ser reenviados: nesses casos a resposta vai sem código.
    const sendable = code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)
    if (sendable) close(ws, code, reason)
    else close(ws)
    await this.release(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    close(ws, 1011, 'error')
    await this.release(ws)
  }

  async alarm(): Promise<void> {
    this.alarmAt = null
    const now = Date.now()
    let record = this.load()
    if (!record) return

    // Se o aviso de uma conexão fechada se perder (queda da instância, por exemplo), a
    // pessoa ficaria "conectada" para sempre e a sala nunca expiraria.
    for (const memberId of this.ghosts(record)) record = disconnect(record, memberId, now)

    if (isExpired(record, now)) {
      await this.destroy()
      return
    }
    const before = record
    record = tick(record, now).record
    if (record !== this.record) {
      this.store(record, now)
      this.broadcast(record, now)
      this.report(measure(before, record, 'clock'), now)
    }
    this.integrations.alarm(record, now)
    // Depois do `tick`, o único prazo que pode continuar vencido é o de expiração, quando
    // ainda há alguém conectado numa sala parada há mais de 7 dias. Sem este piso, o alarme
    // voltaria a disparar na hora, em laço.
    await this.schedule(record, nextDeadline(record) <= now ? now + IDLE_RECHECK_MS : 0)
  }

  private load(): RoomRecord | null {
    if (this.record === undefined) {
      const stored = this.ctx.storage.kv.get<RoomRecord>(RECORD_KEY) ?? null
      // Salas gravadas antes da troca de ritmos guardam "25-5" ou "50-10".
      if (stored) stored.state.rhythm = toRhythmId(stored.state.rhythm) ?? 'long'
      this.record = stored
    }
    return this.record
  }

  private store(record: RoomRecord, now: number): void {
    const before = this.record
    this.ctx.storage.kv.put(RECORD_KEY, record)
    this.record = record
    if (before && before !== record) this.integrations.changed(before, record, now)
  }

  /** Grava o que mudou, reagenda o alarme e avisa quem está na sala. */
  private async commit(next: RoomRecord, now: number): Promise<void> {
    if (next === this.record) return
    // Só acontece quando a última pessoa sai de uma sala parada há mais de 7 dias.
    if (isExpired(next, now)) return this.destroy()
    this.store(next, now)
    await this.schedule(next)
    this.broadcast(next, now)
  }

  private async schedule(record: RoomRecord, notBefore = 0): Promise<void> {
    const at = Math.max(Math.min(nextDeadline(record), this.integrations.deadline(record, Date.now())), notBefore)
    // Alarme adiantado não faz mal: acorda, não acha nada vencido e reagenda. Por isso só
    // regrava quando o novo prazo é mais cedo, o que poupa uma escrita em quase todo evento.
    if (this.alarmAt !== null && this.alarmAt <= at) return
    this.alarmAt = at
    await this.ctx.storage.setAlarm(at)
  }

  private async destroy(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) reject(ws, 'not_found')
    if (this.record) this.integrations.expired(this.record)
    this.record = null
    this.alarmAt = null
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  /** Marca a pessoa como desconectada, mas só quando a última aba dela fecha. */
  private async release(ws: WebSocket): Promise<void> {
    const { memberId } = sessionOf(ws)
    const stored = this.load()
    if (memberId === null || !stored) return

    const hasAnotherTab = this.ctx
      .getWebSockets()
      .some(
        (other) =>
          other !== ws &&
          other.readyState === WebSocket.OPEN &&
          sessionOf(other).memberId === memberId,
      )
    // Erro e fechamento podem chegar para a mesma conexão: a segunda vez não muda nada.
    const member = stored.state.members.find((item) => item.id === memberId)
    if (hasAnotherTab || !member?.connected) return

    const now = Date.now()
    const current = tick(stored, now).record
    await this.commit(disconnect(current, memberId, now), now)
    this.report(measure(stored, current, 'clock'), now)
  }

  /** Manda a medição em segundo plano: a sala não espera nem depende dela. */
  private report(metrics: Metric[], now: number): void {
    if (metrics.length === 0) return
    const record = this.record
    const all = record ? withClock(metrics, record, this.clocks(record)) : metrics
    this.ctx.waitUntil(sendMetrics(this.env, this.ctx.id.toString(), all, now))
  }

  /** O último relato de relógio de cada pessoa conectada. Com várias abas, vale o mais recente. */
  private clocks(record: RoomRecord): Map<string, ClockStats> {
    const latest = new Map<string, ClockStats & { at: number }>()
    for (const [ws, memberId] of this.audience(record)) {
      const { clock } = sessionOf(ws)
      if (clock && clock.at >= (latest.get(memberId)?.at ?? -Infinity)) latest.set(memberId, clock)
    }
    return latest
  }

  /** Quem a sala dá como conectado, mas não tem nenhuma conexão aberta. */
  private ghosts(record: RoomRecord): string[] {
    const online = new Set<string>()
    for (const [, memberId] of this.audience(record)) online.add(memberId)
    return record.state.members
      .filter((member) => member.connected && !online.has(member.id))
      .map((member) => member.id)
  }

  /** Conexões abertas de quem está na sala. Quem ainda não disse `hello` fica de fora. */
  private audience(record: RoomRecord): [WebSocket, string][] {
    const members = new Set(record.state.members.map((member) => member.id))
    const out: [WebSocket, string][] = []
    for (const ws of this.ctx.getWebSockets()) {
      const { memberId } = sessionOf(ws)
      if (memberId !== null && members.has(memberId) && ws.readyState === WebSocket.OPEN) {
        out.push([ws, memberId])
      }
    }
    return out
  }

  private broadcast(record: RoomRecord, now: number): void {
    for (const [ws, you] of this.audience(record)) {
      send(ws, { type: 'state', state: record.state, you, now })
    }
  }

  private perform(record: RoomRecord, effect: Effect): void {
    if (effect.type === 'reaction') {
      for (const [ws] of this.audience(record)) send(ws, effect)
      return
    }
    for (const ws of this.ctx.getWebSockets()) {
      if (sessionOf(ws).memberId !== effect.memberId) continue
      if (effect.reason === 'kicked') {
        send(ws, { type: 'rejected', reason: 'kicked' })
        close(ws, CLOSE_KICKED, 'kicked')
      } else {
        close(ws, CLOSE_LEFT, 'left')
      }
    }
  }

  /** Diz se cabe mais uma conexão, dispensando antes as que abriram e nunca disseram `hello`. */
  private hasRoomForSocket(now: number): boolean {
    const open = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN)
    if (open.length < MAX_SOCKETS) return true
    let freed = 0
    for (const ws of open) {
      const session = sessionOf(ws)
      if (session.memberId === null && now - session.since > HELLO_TIMEOUT_MS) {
        reject(ws, 'invalid')
        freed += 1
      }
    }
    return open.length - freed < MAX_SOCKETS
  }

  private pace(ws: WebSocket, now: number): 'ok' | 'limited' | 'flood' {
    let window = this.windows.get(ws)
    if (!window || now - window.start >= THROTTLE_WINDOW_MS) {
      window = { start: now, count: 0 }
      this.windows.set(ws, window)
    }
    window.count += 1
    if (window.count > FLOOD_EVENTS) return 'flood'
    return window.count > THROTTLE_EVENTS ? 'limited' : 'ok'
  }
}
