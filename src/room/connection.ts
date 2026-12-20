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
  type ServerMessage,
} from '@shared/protocol'
import { getRoomPreview, roomSocketUrl } from '../api/client'

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed'
export type ClosedReason = RejectReason | 'left'

export interface RoomSnapshot {
  status: ConnectionStatus
  state: RoomState | null
  /** Id público de quem está neste navegador. */
  you: string | null
  /** Relógio do servidor menos o relógio local, em ms. */
  clockOffset: number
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
}

const RETRY_MS = [500, 1000, 2000, 4000, 8000, 15000]
const PING_MS = 30_000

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
  private attempt = 0
  private awaitingPong = false
  private disposed = false
  private snapshot: RoomSnapshot = {
    status: 'connecting',
    state: null,
    you: null,
    clockOffset: 0,
    closedReason: null,
    lastError: null,
  }

  constructor(options: ConnectionOptions) {
    this.options = options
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
        this.update({
          status: 'open',
          state: message.state,
          you: message.you,
          clockOffset: message.now - Date.now(),
        })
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
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = null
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
