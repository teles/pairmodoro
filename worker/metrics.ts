/**
 * Medição de uso, enviada do servidor para o PostHog. Nada roda no navegador.
 *
 * O que vai: o tipo do acontecimento e números (ciclo, pessoas na sala, ritmo).
 * O que nunca vai: endereço ou nome da sala, apelidos, metas, tarefas, mensagens e IP.
 * Cada pessoa aparece como um código derivado da chave do navegador, sem volta para a chave.
 *
 * Sem o segredo `POSTHOG_KEY` (desenvolvimento local, por exemplo), nada é enviado.
 */
import { RATING_REASONS, RHYTHMS } from '../shared/protocol.ts'
import type { RoomRecord } from '../shared/room.ts'

export interface Metric {
  event: string
  /** Chave secreta do navegador de quem fez. Vira um código irreversível antes de sair daqui. */
  key: string
  properties: Record<string, string | number | boolean>
}

/** `clock`: a fase virou pelo relógio. `event`: alguém pediu. */
export type Cause = 'clock' | 'event'

/** O teste de ponta a ponta usa chaves com este começo: não entram na medição. */
const TEST_KEY_PREFIX = 'smoke-'
const SEND_TIMEOUT_MS = 5000

/** Compara a sala antes e depois de uma mudança e diz o que vale medir. */
export function measure(before: RoomRecord, after: RoomRecord, cause: Cause): Metric[] {
  if (before === after) return []
  const was = before.state
  const now = after.state
  const keyOf = new Map(Object.entries(after.keys).map(([key, memberId]) => [memberId, key]))
  const present = now.members.filter((member) => member.connected)
  const out: Metric[] = []
  const push = (event: string, memberId: string, properties: Metric['properties'] = {}): void => {
    const key = keyOf.get(memberId)
    if (key) out.push({ event, key, properties: { rhythm: now.rhythm, members: present.length, ...properties } })
  }

  const known = new Map(was.members.map((member) => [member.id, member]))
  for (const member of now.members) {
    if (!known.has(member.id)) {
      push('member_joined', member.id, { phase: now.phase, owner: keyOf.get(member.id) === after.ownerKey })
    }
  }

  const focusBegan = now.phase === 'focus' && (was.phase !== 'focus' || was.cycle !== now.cycle)
  if (focusBegan) {
    for (const member of present) {
      push('focus_started', member.id, { cycle: now.cycle, has_goal: now.goal !== '', has_task: member.task !== '' })
    }
  }

  // Encerrar a sessão no meio do foco não conta como ciclo feito; pular para a pausa conta, marcado.
  const lastCycle = was.cycle >= RHYTHMS[was.rhythm].cycles
  const focusDone =
    was.phase === 'focus' &&
    (now.phase === 'break' || (now.phase === 'ended' && cause === 'clock' && lastCycle))
  if (focusDone) {
    for (const member of present) {
      push('cycle_completed', member.id, { cycle: was.cycle, skipped: cause === 'event' })
    }
  }

  if (was.phase !== 'ended' && now.phase === 'ended') {
    for (const member of present) {
      push('session_ended', member.id, {
        cycle: now.cycle,
        focused_minutes: Math.round(now.focusedMs / 60_000),
        by_clock: cause === 'clock',
      })
    }
  }

  if (cause === 'event') {
    const oldMessages = new Set(was.chat.map((message) => message.id))
    for (const message of now.chat) {
      if (!oldMessages.has(message.id)) push('chat_message_sent', message.memberId)
    }
    for (const member of now.members) {
      if (member.checkin !== null && known.get(member.id)?.checkin !== member.checkin) {
        push('checkin_answered', member.id, { result: member.checkin })
      }
    }
    // A nota vai assim que é dada; o que pesou vai depois, num segundo evento, com a nota junto.
    const oldRatings = before.ratings ?? {}
    for (const [memberId, rating] of Object.entries(after.ratings ?? {})) {
      const old = oldRatings[memberId]
      if (!old) {
        push('session_rated', memberId, {
          score: rating.score,
          cycle: now.cycle,
          focused_minutes: Math.round(now.focusedMs / 60_000),
        })
      } else if (old.reasons === null && rating.reasons && rating.reasons.length > 0) {
        const reasons = rating.reasons
        push('session_feedback', memberId, {
          score: rating.score,
          ...Object.fromEntries(RATING_REASONS.map((reason) => [`reason_${reason}`, reasons.includes(reason)])),
        })
      }
    }
  }

  return out
}

async function digest(text: string, bytes: number): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash).slice(0, bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Corpo do pedido ao PostHog. Separado do envio para dar para conferir o que sai. */
export async function toBatch(
  apiKey: string,
  roomId: string,
  metrics: Metric[],
  now: number,
): Promise<{ api_key: string; batch: { event: string; timestamp: string; properties: Metric['properties'] }[] }> {
  const timestamp = new Date(now).toISOString()
  // O código da sala mistura o segredo: sem ele, ninguém liga o código a um endereço.
  const room = `r_${await digest(`${apiKey}:${roomId}`, 8)}`
  const batch = await Promise.all(
    metrics
      .filter((metric) => !metric.key.startsWith(TEST_KEY_PREFIX))
      .map(async (metric) => ({
        event: metric.event,
        timestamp,
        properties: {
          ...metric.properties,
          room,
          distinct_id: `u_${await digest(`pairmodoro:${metric.key}`, 16)}`,
          // Aparece na coluna "Library" do PostHog: separa estes eventos dos de outros apps no mesmo projeto.
          $lib: 'pairmodoro',
          // Sem perfil de pessoa e sem localização: o IP que o PostHog vê é o da Cloudflare.
          $process_person_profile: false,
          $geoip_disable: true,
        },
      })),
  )
  return { api_key: apiKey, batch }
}

/** Envia sem nunca atrapalhar a sala: qualquer falha fica só no registro. */
export async function sendMetrics(
  env: Env,
  roomId: string,
  metrics: Metric[],
  now: number,
  send: typeof fetch = fetch,
): Promise<void> {
  // O segredo não aparece no wrangler.jsonc, então não está no tipo gerado de `Env`.
  const apiKey = (env as { POSTHOG_KEY?: string }).POSTHOG_KEY
  if (!apiKey || metrics.length === 0) return
  try {
    const body = await toBatch(apiKey, roomId, metrics, now)
    if (body.batch.length === 0) return
    const response = await send(`${env.POSTHOG_HOST}/batch/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!response.ok) console.warn(JSON.stringify({ metrics: 'rejected', status: response.status }))
  } catch (error) {
    console.warn(JSON.stringify({ metrics: 'failed', reason: error instanceof Error ? error.name : 'unknown' }))
  }
}
