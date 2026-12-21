import {
  CLOSE_KICKED,
  CLOSE_LEFT,
  CLOSE_REJECTED,
  PING,
  PONG,
  type AvatarColor,
  type ErrorCode,
  type Reaction,
  type RejectReason,
  type RoomEvent,
  type RoomState,
  type ClockReport,
  type ServerMessage,
  type SyncRequest,
} from '@shared/protocol'
import { getRoomPreview, roomSocketUrl } from '../api/client'
import { ServerClock } from './clock'

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed'
export type ClosedReason = RejectReason | 'left'

export interface RoomSnapshot {
  status: ConnectionStatus
  state: RoomState | null
  /** Id público de quem está neste navegador. */
  you: string | null
  closedReason: ClosedReason | null
  lastError: ErrorCode | null
}

export interface ReactionEvent {
  memberId: string
  emoji: Reaction
}

/**
 * O pedaço do WebSocket que a conexão usa. A demonstração troca o WebSocket por uma sala
 * que roda no próprio navegador, com esta mesma cara.
 */
export interface SocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number): void
  addEventListener(type: 'open', listener: () => void): void
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  addEventListener(type: 'close', listener: (event: { code: number }) => void): void
}

const OPEN = 1

export interface ConnectionOptions {
  slug: string
  key: string
  name: string
  color: AvatarColor
  /** Abre a conexão com a sala. Sem ela, um WebSocket para o servidor. */
  openSocket?: (slug: string) => SocketLike
  /** Trocáveis nos testes. */
  socketUrl?: (slug: string) => string
  roomExists?: (slug: string) => Promise<boolean>
  pingMs?: number
  retryMs?: number[]
  /** Relógio local para o acerto da hora. Trocável nos testes. */
  clock?: ServerClock
}

const RETRY_MS = [500, 1000, 2000, 4000, 8000, 15000]
const PING_MS = 30_000
/** Idas e voltas por rodada de acerto do relógio: fica a mais rápida. */
const SYNC_SAMPLES = 4
/** O relógio local anda num ritmo um pouco diferente do servidor: acerta de novo de tempos em tempos. */
const RESYNC_MS = 30 * 60_000
/**
 * Tempo mínimo com a aba escondida para medir de novo quando ela volta. O caso que importa é o
 * computador que dormiu; quem só alterna de janela não precisa, e cada medição acorda a sala.
 */
const HIDDEN_RESYNC_MS = 2 * 60_000
/** Chegadas de estado guardadas para o relato do relógio. */
const ARRIVALS_KEPT = 50

/**
 * Mantém o WebSocket da sala vivo e guarda o último estado recebido.
 * O estado é sempre o que o servidor mandou: nada é adivinhado aqui.
 */
export class RoomConnection {
  private readonly options: ConnectionOptions
  private socket: SocketLike | null = null
  private listeners = new Set<() => void>()
  private reactionListeners = new Set<(event: ReactionEvent) => void>()
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private resyncTimer: ReturnType<typeof setInterval> | null = null
  private attempt = 0
  private awaitingPong = false
  private disposed = false
  /** Idas e voltas que faltam na rodada atual de acerto do relógio. */
  private syncLeft = 0
  /** Quando a rodada atual começou, no relógio local. Respostas de antes disso são ignoradas. */
  private syncSince = -Infinity
  /** Desde quando a aba está escondida, no relógio do sistema. `null` com ela à vista. */
  private hiddenSince: number | null = null
  /** Hora do servidor e hora local de chegada dos estados desde o último relato do relógio. */
  private arrivals: { now: number; at: number }[] = []
  /** O atraso da conta antiga no último relato, para repetir quando não chegou estado novo. */
  private lastLag: number | null = null
  private snapshot: RoomSnapshot = {
    status: 'connecting',
    state: null,
    you: null,
    closedReason: null,
    lastError: null,
  }

  /** A hora do servidor, acertada pela ida e volta. Uma só por conexão, mesmo com reconexões. */
  readonly clock: ServerClock

  constructor(options: ConnectionOptions) {
    this.options = options
    this.clock = options.clock ?? new ServerClock()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): RoomSnapshot => this.snapshot

  onReaction(listener: (event: ReactionEvent) => void): () => void {
    this.reactionListeners.add(listener)
    return () => this.reactionListeners.delete(listener)
  }

  connect(): void {
    // Depois de um `dispose`, conectar de novo reabre a mesma instância.
    this.disposed = false
    if (this.socket || this.snapshot.status === 'closed') return
    const socket: SocketLike = this.options.openSocket
      ? this.options.openSocket(this.options.slug)
      : new WebSocket((this.options.socketUrl ?? roomSocketUrl)(this.options.slug))
    this.socket = socket

    socket.addEventListener('open', () => {
      if (this.socket !== socket) return
      const { key, name, color } = this.options
      socket.send(JSON.stringify({ type: 'hello', key, name, color }))
      this.startPing()
      // Conexão nova: o relógio local pode ter parado enquanto ela estava caída.
      this.sync()
    })
    socket.addEventListener('message', (event) => {
      if (this.socket !== socket || typeof event.data !== 'string') return
      this.receive(event.data)
    })
    socket.addEventListener('close', (event) => {
      if (this.socket !== socket) return
      this.socket = null
      this.stopPing()
      this.handleClose(event.code)
    })
  }

  send(event: RoomEvent): void {
    if (this.socket?.readyState !== OPEN) return
    this.update({ lastError: null })
    this.socket.send(JSON.stringify(event))
  }

  /**
   * A aba sumiu ou voltou. Se ficou escondida por um bom tempo, o computador pode ter dormido
   * com ela aberta: acerta o relógio de novo. O tempo escondida é medido pelo relógio do sistema
   * (`now`), porque o relógio local da contagem pode ter parado justamente nesse intervalo.
   */
  visibility(visible: boolean, now = Date.now()): void {
    if (!visible) {
      this.hiddenSince ??= now
      return
    }
    const since = this.hiddenSince
    this.hiddenSince = null
    if (since !== null && now - since >= HIDDEN_RESYNC_MS) this.sync()
  }

  /** Sai da sala de vez. Quem só fecha a aba pode voltar dentro de 2 minutos. */
  leave(successorId?: string): void {
    this.send({ type: 'leave', successorId })
    this.finish('left')
  }

  /** Fecha a conexão sem sair da sala: a pessoa fica "sem conexão" e pode voltar. */
  dispose(): void {
    this.disposed = true
    this.clearTimers()
    const socket = this.socket
    this.socket = null
    socket?.close(1000)
  }

  private receive(raw: string): void {
    const receivedAt = this.clock.read()
    if (raw === PONG) {
      this.awaitingPong = false
      return
    }
    let message: ServerMessage
    try {
      message = JSON.parse(raw) as ServerMessage
    } catch {
      return
    }
    switch (message.type) {
      case 'state':
        this.attempt = 0
        // A hora que vem com o estado já chegou atrasada: só serve de piso para o relógio. Se o
        // piso desmente a estimativa, o relógio local parou: mede de novo já, sem esperar o
        // intervalo mínimo, que é contado justamente nesse relógio.
        if (this.clock.arrival(message.now, receivedAt)) {
          // As chegadas de antes do relógio parar não combinam com a estimativa nova.
          this.arrivals = []
          this.sync()
        }
        this.arrivals.push({ now: message.now, at: receivedAt })
        if (this.arrivals.length > ARRIVALS_KEPT) this.arrivals.shift()
        this.update({ status: 'open', state: message.state, you: message.you })
        break
      case 'time':
        this.measure(message.t, receivedAt, message.now)
        break
      case 'reaction':
        for (const listener of this.reactionListeners) {
          listener({ memberId: message.memberId, emoji: message.emoji })
        }
        break
      case 'rejected':
        this.finish(message.reason)
        break
      case 'error':
        this.update({ lastError: message.code })
        break
    }
  }

  /** A conexão foi encerrada de vez, por quem usa ou pelo servidor. */
  private isOver(): boolean {
    return this.disposed || this.snapshot.status === 'closed'
  }

  private handleClose(code: number): void {
    if (this.isOver()) return
    if (code === CLOSE_KICKED) return this.finish('kicked')
    if (code === CLOSE_LEFT) return this.finish('left')
    if (code === CLOSE_REJECTED) return this.finish('invalid')
    this.update({ status: 'reconnecting' })
    void this.retry()
  }

  private async retry(): Promise<void> {
    const delays = this.options.retryMs ?? RETRY_MS
    const delay = delays[Math.min(this.attempt, delays.length - 1)]
    this.attempt += 1
    await new Promise<void>((resolve) => {
      this.retryTimer = setTimeout(resolve, delay)
    })
    this.retryTimer = null
    if (this.isOver()) return

    // Um WebSocket que falha não diz por quê: confere se a sala ainda existe.
    const exists = await (this.options.roomExists ?? defaultRoomExists)(this.options.slug)
    if (this.isOver()) return
    if (!exists) return this.finish('not_found')
    this.connect()
  }

  private finish(reason: ClosedReason): void {
    this.clearTimers()
    const socket = this.socket
    this.socket = null
    this.update({ status: 'closed', closedReason: reason })
    socket?.close(1000)
  }

  /** Começa uma rodada de idas e voltas. As amostras antigas deixam de valer. */
  private sync(): void {
    this.clock.restart()
    this.syncSince = this.clock.read()
    this.syncLeft = SYNC_SAMPLES
    this.sendSync()
  }

  private sendSync(): void {
    const socket = this.socket
    if (!socket || socket.readyState !== OPEN) return
    socket.send(JSON.stringify({ type: 'sync', t: this.clock.read() } satisfies SyncRequest))
  }

  private measure(sentAt: number, receivedAt: number, serverNow: number): void {
    // Resposta de uma rodada anterior, ou um `t` que este navegador não mandou.
    if (!(sentAt >= this.syncSince && sentAt <= receivedAt)) return
    this.clock.roundTrip(sentAt, receivedAt, serverNow)
    this.syncLeft -= 1
    if (this.syncLeft > 0) this.sendSync()
    else if (this.syncLeft === 0) this.report()
  }

  /**
   * Conta à sala, para a medição de uso, a ida e volta mais rápida da rodada e quanto a conta
   * antiga deixaria o relógio atrasado: a mediana do atraso com que cada estado chegou, medido
   * pelo relógio já acertado.
   */
  private report(): void {
    const rtt = this.clock.fastest
    const socket = this.socket
    if (rtt === null || !socket || socket.readyState !== OPEN) return
    const lags = this.arrivals
      .map(({ now, at }) => (this.clock.serverAt(at) ?? now) - now)
      .sort((a, b) => a - b)
    this.arrivals = []
    if (lags.length > 0) this.lastLag = lags[Math.floor(lags.length / 2)]
    const lag = this.lastLag === null ? {} : { lag: Math.round(this.lastLag) }
    socket.send(JSON.stringify({ type: 'clock', rtt: Math.round(rtt), ...lag } satisfies ClockReport))
  }

  private startPing(): void {
    this.stopPing()
    this.awaitingPong = false
    this.pingTimer = setInterval(() => {
      const socket = this.socket
      if (!socket || socket.readyState !== OPEN) return
      if (this.awaitingPong) {
        // Sem resposta desde o último ping: a conexão morreu sem avisar.
        socket.close(4000)
        return
      }
      this.awaitingPong = true
      socket.send(PING)
    }, this.options.pingMs ?? PING_MS)
    this.resyncTimer = setInterval(() => this.sync(), RESYNC_MS)
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = null
    if (this.resyncTimer) clearInterval(this.resyncTimer)
    this.resyncTimer = null
  }

  private clearTimers(): void {
    this.stopPing()
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
  }

  private update(patch: Partial<RoomSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const listener of this.listeners) listener()
  }
}

async function defaultRoomExists(slug: string): Promise<boolean> {
  try {
    return (await getRoomPreview(slug)) !== null
  } catch {
    // Sem rede não dá para saber: continua tentando.
    return true
  }
}
