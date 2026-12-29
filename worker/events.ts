/**
 * Porta de entrada do que chega pelo WebSocket. As regras em `shared/room.ts`
 * confiam no formato do evento, então nada passa daqui sem ser conferido.
 */
import {
  isValidKey,
  PUBLIC_RHYTHMS,
  RATING_REASONS,
  SCORES,
  toRhythmId,
  type AvatarColor,
  type ClientMessage,
  type RatingReason,
  type RhythmId,
  type Score,
} from '../shared/protocol.ts'

export const MAX_FRAME_BYTES = 2048
/** Ida e volta ou atraso de relógio acima disto não é rede, é erro: fica de fora. */
const MAX_CLOCK_MS = 60_000
/** Ids que a sala distribui são curtos ("m12", "r40"): nada maior do que isto é um id de verdade. */
const MAX_ID_LENGTH = 16

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH
}

function within(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

/** Ritmo conhecido, com os nomes antigos ("25-5", "50-10") já traduzidos. `null` para o resto. */
export function parseRhythm(value: unknown): RhythmId | null {
  return toRhythmId(value)
}

/** O ritmo de demonstração só existe onde `ALLOW_DEMO_RHYTHM` é "true". */
export function isRhythmAllowed(rhythm: RhythmId, env: Env): boolean {
  return env.ALLOW_DEMO_RHYTHM === 'true' || PUBLIC_RHYTHMS.includes(rhythm)
}

export function fitsInFrame(text: string): boolean {
  // Cada caractere ocupa ao menos um byte: o primeiro teste evita codificar um quadro gigante.
  return text.length <= MAX_FRAME_BYTES && new TextEncoder().encode(text).byteLength <= MAX_FRAME_BYTES
}

/** Devolve o evento só com os campos conhecidos, ou `null` se o formato não for reconhecido. */
export function parseEvent(raw: string): ClientMessage | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null
  const input = data as Record<string, unknown>

  switch (input.type) {
    case 'hello':
      // Um `hello` malformado segue adiante "vazio": quem recusa é `join`, e a conexão
      // é fechada com o motivo, em vez de ficar aberta sem nunca entrar na sala.
      return {
        type: 'hello',
        // Mesmo formato da `ownerKey` no contrato HTTP.
        key: isValidKey(input.key) ? input.key : '',
        name: typeof input.name === 'string' ? input.name : '',
        color: input.color as AvatarColor,
      }
    case 'set_task':
    case 'set_goal':
    case 'chat':
      return typeof input.text === 'string' ? { type: input.type, text: input.text } : null
    case 'set_name':
      return typeof input.name === 'string' ? { type: 'set_name', name: input.name } : null
    case 'toggle_done':
    case 'start':
    case 'pause':
    case 'resume':
    case 'skip':
    case 'extend':
    case 'end':
    case 'again':
      return { type: input.type }
    case 'set_rhythm': {
      const rhythm = parseRhythm(input.rhythm)
      return rhythm ? { type: 'set_rhythm', rhythm } : null
    }
    case 'set_control':
      return oneOf(input.control, ['admin', 'everyone'])
        ? { type: 'set_control', control: input.control }
        : null
    case 'set_goal_result':
      return oneOf(input.result, ['reached', 'partial', 'later'])
        ? { type: 'set_goal_result', result: input.result }
        : null
    case 'away':
      return typeof input.on === 'boolean' ? { type: 'away', on: input.on } : null
    case 'checkin':
      return oneOf(input.result, ['done', 'continue', 'distracted'])
        ? { type: 'checkin', result: input.result }
        : null
    case 'rate':
      return SCORES.includes(input.score as Score) ? { type: 'rate', score: input.score as Score } : null
    case 'rate_reasons': {
      const reasons = input.reasons
      if (!Array.isArray(reasons) || reasons.length > RATING_REASONS.length) return null
      if (!reasons.every((reason) => oneOf(reason, RATING_REASONS))) return null
      return { type: 'rate_reasons', reasons: [...new Set(reasons as RatingReason[])] }
    }
    case 'request':
      return oneOf(input.kind, ['pause', 'extend']) ? { type: 'request', kind: input.kind } : null
    case 'resolve_request':
      return isId(input.id) && typeof input.accept === 'boolean'
        ? { type: 'resolve_request', id: input.id, accept: input.accept }
        : null
    case 'react':
      return oneOf(input.emoji, ['thumbs_up', 'coffee']) ? { type: 'react', emoji: input.emoji } : null
    case 'kick':
    case 'transfer_admin':
      return isId(input.memberId) ? { type: input.type, memberId: input.memberId } : null
    case 'sync':
      // Só volta para quem mandou, então basta ser um número que o JSON aceite de volta.
      return typeof input.t === 'number' && Number.isFinite(input.t) ? { type: 'sync', t: input.t } : null
    case 'clock':
      if (!within(input.rtt, 0, MAX_CLOCK_MS)) return null
      if (input.lag === undefined) return { type: 'clock', rtt: input.rtt }
      return within(input.lag, -MAX_CLOCK_MS, MAX_CLOCK_MS) ? { type: 'clock', rtt: input.rtt, lag: input.lag } : null
    case 'leave':
      if (input.successorId === undefined) return { type: 'leave' }
      return isId(input.successorId)
        ? { type: 'leave', successorId: input.successorId }
        : null
    default:
      return null
  }
}
