/**
 * Contrato entre o navegador e a sala (Durable Object ou simulador do MSW).
 * Este arquivo só tem tipos e constantes: a lógica fica em `room.ts`.
 */

export const MAX_MEMBERS = 8
/** Sala parada por uma semana some: o link do time sobrevive ao fim de semana. */
export const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const DISCONNECT_GRACE_MS = 2 * 60 * 1000
export const EXTEND_MS = 5 * 60 * 1000
export const WARNING_MS = 30 * 1000

export const MAX_NAME_LENGTH = 24
/** Nome de sala escolhido por quem cria ou administra. Os sorteados ("Lontra Calma") são bem menores. */
export const MAX_ROOM_NAME_LENGTH = 40
export const MAX_TASK_LENGTH = 80
export const MAX_GOAL_LENGTH = 80
export const MAX_CHAT_LENGTH = 280
export const MAX_CHAT_HISTORY = 50

/**
 * Formato da chave secreta de cada navegador (e da `ownerKey`). O navegador gera 32
 * dígitos hexadecimais; o servidor aceita qualquer texto simples entre 16 e 64 caracteres.
 */
export const KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/

export function isValidKey(value: unknown): value is string {
  return typeof value === 'string' && KEY_PATTERN.test(value)
}

export type RhythmId = 'short' | 'long' | 'demo'

export interface Rhythm {
  id: RhythmId
  focusMs: number
  /** Pausa entre um foco e o próximo. */
  breakMs: number
  /** Pausa depois do último foco. A sessão termina quando ela acaba. */
  finalBreakMs: number
  cycles: number
}

const MINUTE = 60 * 1000

export const RHYTHMS: Record<RhythmId, Rhythm> = {
  // Sessão curta: um pomodoro e uma pausa.
  short: { id: 'short', focusMs: 25 * MINUTE, breakMs: 5 * MINUTE, finalBreakMs: 5 * MINUTE, cycles: 1 },
  // Sessão longa: o pomodoro clássico, quatro focos e a pausa longa no fim.
  long: { id: 'long', focusMs: 25 * MINUTE, breakMs: 5 * MINUTE, finalBreakMs: 15 * MINUTE, cycles: 4 },
  // Só para desenvolvimento: ciclos de segundos, para ver a sala mudar de fase.
  demo: { id: 'demo', focusMs: 40 * 1000, breakMs: 45 * 1000, finalBreakMs: 60 * 1000, cycles: 2 },
}

export const PUBLIC_RHYTHMS: RhythmId[] = ['short', 'long']

/**
 * Ritmos que existiram antes. Salas antigas guardadas e abas abertas numa versão
 * anterior ainda podem mandar esses nomes: viram a sessão longa.
 */
const LEGACY_RHYTHMS: Record<string, RhythmId> = { '25-5': 'long', '50-10': 'long' }

export function toRhythmId(value: unknown): RhythmId | null {
  if (typeof value !== 'string') return null
  if (Object.hasOwn(RHYTHMS, value)) return value as RhythmId
  return Object.hasOwn(LEGACY_RHYTHMS, value) ? LEGACY_RHYTHMS[value] : null
}

/** Duração da pausa que vem depois do foco `cycle`. */
export function breakMsAfter(rhythm: Rhythm, cycle: number): number {
  return cycle >= rhythm.cycles ? rhythm.finalBreakMs : rhythm.breakMs
}

/** Duração total da sessão, com todas as pausas. */
export function sessionMs(rhythm: Rhythm): number {
  return rhythm.cycles * rhythm.focusMs + (rhythm.cycles - 1) * rhythm.breakMs + rhythm.finalBreakMs
}

export type Phase = 'lobby' | 'focus' | 'break' | 'ended'
export type Control = 'admin' | 'everyone'
export type Checkin = 'done' | 'continue' | 'distracted'
export type GoalResult = 'reached' | 'partial' | 'later'
export type Reaction = 'thumbs_up' | 'coffee'
export type RequestKind = 'pause' | 'extend'

/** Nota da sessão, de 1 a 5, dada por cada pessoa na tela final. */
export type Score = 1 | 2 | 3 | 4 | 5
export const SCORES: Score[] = [1, 2, 3, 4, 5]
/** O que pesou na nota. Opções de toque, sem texto livre: nada pessoal sai daqui. */
/**
 * De onde veio a visita que criou a sala, só para a medição. Uma lista fixa: o endereço de
 * onde a pessoa veio nunca sai do navegador, só um destes nomes.
 */
export const ORIGINS = ['producthunt', 'linkedin', 'tabnews', 'github', 'hackernews', 'x', 'search'] as const
export type Origin = (typeof ORIGINS)[number]

export const RATING_REASONS = ['clock_helped', 'chat_helped', 'chat_distracted', 'too_few', 'too_short', 'too_long'] as const
export type RatingReason = (typeof RATING_REASONS)[number]
/**
 * Onde a pessoa está na avaliação: `rated` deu a nota, `done` também respondeu (ou pulou)
 * o que pesou. A nota em si não fica aqui: o estado vai para a sala inteira.
 */
export type Feedback = 'rated' | 'done'

export const AVATAR_COLORS = [
  'tomato',
  'blue',
  'orange',
  'green',
  'purple',
  'pink',
  'cyan',
  'brown',
] as const
export type AvatarColor = (typeof AVATAR_COLORS)[number]

export interface CycleLog {
  cycle: number
  task: string
  done: boolean
}

export interface Member {
  id: string
  name: string
  color: AvatarColor
  connected: boolean
  disconnectedAt: number | null
  /** "Volto já": a pessoa saiu da mesa, o timer do grupo continua. */
  away: boolean
  /** Tarefa do ciclo atual, ou do próximo quando a sala está na pausa. */
  task: string
  taskDone: boolean
  /** Resposta de "Como foi o seu foco?" na pausa atual. */
  checkin: Checkin | null
  /** Avaliação da sessão na tela final. Salas guardadas antes dela não têm o campo. */
  feedback?: Feedback | null
  /**
   * Focos que a pessoa colheu desde que entrou: os que terminaram pelo relógio com ela na
   * sala, sem "Volto já" e tendo entrado até a metade deles. É o que os hábitos contam.
   * Salas guardadas antes não têm o campo.
   */
  focusCount?: number
  /** Entrou no foco atual depois da metade: este foco não conta para ela. Some quando o foco acaba. */
  lateForFocus?: boolean
  joinedAt: number
  log: CycleLog[]
}

/** Quem colheu um tomate no fim de um foco. Guarda nome e cor porque a pessoa pode sair na pausa. */
export interface HarvestPicker {
  id: string
  name: string
  color: AvatarColor
}

/** A colheita do último foco, mostrada na pausa. */
export interface Harvest {
  cycle: number
  pickers: HarvestPicker[]
  /** Todo mundo que estava na sala no fim colheu, e eram pelo menos duas pessoas. */
  everyone: boolean
}

export interface ChatMessage {
  id: string
  memberId: string
  name: string
  color: AvatarColor
  text: string
  at: number
}

export interface RoomRequest {
  id: string
  memberId: string
  kind: RequestKind
  at: number
}

export interface RoomState {
  slug: string
  name: string
  createdAt: number
  lastActiveAt: number
  rhythm: RhythmId
  control: Control
  goal: string
  goalResult: GoalResult | null
  phase: Phase
  /** Ciclo atual, de 1 até `RHYTHMS[rhythm].cycles`. */
  cycle: number
  /** Hora (epoch ms) em que a fase termina. `null` fora de foco e pausa, ou com o foco pausado. */
  phaseEndsAt: number | null
  phaseStartedAt: number | null
  paused: { remainingMs: number; by: string } | null
  adminId: string | null
  /** Quem controla o timer enquanto a pessoa admin está sem conexão. */
  actingAdminId: string | null
  members: Member[]
  /** Só existe durante a pausa: some quando o foco começa. */
  chat: ChatMessage[]
  requests: RoomRequest[]
  focusedMs: number
  restedMs: number
  /** Sala fixa de um hábito: quem entra pode fazer dela um hábito seu. Salas antigas não têm o campo. */
  habit?: boolean
  /**
   * Criada por um assistente com "começar ao entrar": o primeiro foco começa quando a
   * primeira pessoa entra, sem passar pela antessala. Some assim que o foco começa.
   */
  startOnJoin?: boolean
  /**
   * Cesta da sala: um tomate por pessoa em cada foco colhido. Acumula enquanto a sala
   * existir, de rodada em rodada. Salas guardadas antes não têm os campos da colheita.
   */
  harvest?: number
  /** Tomates colhidos na rodada atual. Zera no "Começar". */
  roundHarvest?: number
  /** Colheita do último foco. Só existe na pausa que vem logo depois dele. */
  lastHarvest?: Harvest | null
}

export type ClientEvent =
  | { type: 'hello'; key: string; name: string; color: AvatarColor }
  | { type: 'set_task'; text: string }
  | { type: 'toggle_done' }
  | { type: 'set_goal'; text: string }
  | { type: 'set_name'; name: string }
  | { type: 'set_rhythm'; rhythm: RhythmId }
  | { type: 'set_control'; control: Control }
  | { type: 'start' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'skip' }
  | { type: 'extend' }
  | { type: 'end' }
  | { type: 'again' }
  | { type: 'set_goal_result'; result: GoalResult }
  | { type: 'away'; on: boolean }
  | { type: 'checkin'; result: Checkin }
  | { type: 'rate'; score: Score }
  | { type: 'rate_reasons'; reasons: RatingReason[] }
  | { type: 'chat'; text: string }
  | { type: 'request'; kind: RequestKind }
  | { type: 'resolve_request'; id: string; accept: boolean }
  | { type: 'react'; emoji: Reaction }
  | { type: 'kick'; memberId: string }
  | { type: 'transfer_admin'; memberId: string }
  | { type: 'leave'; successorId?: string }

export type RoomEvent = Exclude<ClientEvent, { type: 'hello' }>

/**
 * Pedido da hora do servidor, para o navegador acertar o relógio pela ida e volta
 * (algoritmo de Cristian). `t` é o relógio local de quem pediu e volta igual na resposta.
 * Não muda a sala e vale antes do `hello`.
 */
export interface SyncRequest {
  type: 'sync'
  t: number
}

/**
 * O que o navegador mediu do próprio relógio, para a medição de uso: a ida e volta mais rápida
 * da última rodada e quanto a conta antiga (hora da mensagem menos a hora local) deixaria o
 * relógio atrasado, em ms. Não muda a sala nem tem resposta.
 */
export interface ClockReport {
  type: 'clock'
  rtt: number
  lag?: number
}

/** Tudo o que o navegador manda pelo WebSocket, fora o `ping`. */
export type ClientMessage = ClientEvent | SyncRequest | ClockReport

export type RejectReason = 'full' | 'not_found' | 'kicked' | 'invalid'

export type ErrorCode =
  | 'not_allowed'
  | 'wrong_phase'
  | 'invalid'
  | 'not_joined'
  | 'too_fast'

export type ServerMessage =
  | { type: 'state'; state: RoomState; you: string; now: number }
  /** Resposta ao `sync`: o `t` de quem pediu e a hora do servidor quando o pedido chegou. */
  | { type: 'time'; t: number; now: number }
  | { type: 'reaction'; memberId: string; emoji: Reaction }
  | { type: 'rejected'; reason: RejectReason }
  | { type: 'error'; code: ErrorCode }

/** Mensagens de manutenção da conexão, respondidas sem acordar a sala. */
export const PING = 'ping'
export const PONG = 'pong'

/** Códigos de fechamento do WebSocket usados pela sala. */
export const CLOSE_REJECTED = 4001
export const CLOSE_KICKED = 4002
export const CLOSE_LEFT = 4003
