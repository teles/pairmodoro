/**
 * Porta de entrada do que chega pelo WebSocket. As regras em `shared/room.ts`
 * confiam no formato do evento, então nada passa daqui sem ser conferido.
 */
import {
  isValidKey,
  PUBLIC_RHYTHMS,
  RHYTHMS,
  type AvatarColor,
  type ClientEvent,
  type RhythmId,
} from '../shared/protocol.ts'

export const MAX_FRAME_BYTES = 2048
/** Ids que a sala distribui são curtos ("m12", "r40"): nada maior do que isto é um id de verdade. */
const MAX_ID_LENGTH = 16

const RHYTHM_IDS = Object.keys(RHYTHMS) as RhythmId[]

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

export function isRhythmId(value: unknown): value is RhythmId {
  // Lista fechada em vez de `value in RHYTHMS`: o operador `in` aceitaria "constructor".
  return oneOf(value, RHYTHM_IDS)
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
export function parseEvent(raw: string): ClientEvent | null {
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
    case 'toggle_done':
    case 'start':
    case 'pause':
    case 'resume':
    case 'skip':
    case 'extend':
    case 'end':
    case 'again':
      return { type: input.type }
    case 'set_rhythm':
      return isRhythmId(input.rhythm) ? { type: 'set_rhythm', rhythm: input.rhythm } : null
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
    case 'leave':
      if (input.successorId === undefined) return { type: 'leave' }
      return isId(input.successorId)
        ? { type: 'leave', successorId: input.successorId }
        : null
    default:
      return null
  }
}
