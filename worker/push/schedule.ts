/**
 * Horários dos lembretes no fuso de quem pediu. "21:00 em São Paulo" vira um instante
 * em UTC a cada dia, inclusive nas trocas de horário de verão de outros fusos.
 */

interface LocalParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

const formats = new Map<string, Intl.DateTimeFormat>()

function format(timeZone: string): Intl.DateTimeFormat {
  let found = formats.get(timeZone)
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    formats.set(timeZone, found)
  }
  return found
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false
  try {
    format(value)
    return true
  } catch {
    return false
  }
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && TIME.test(value)
}

function localParts(at: number, timeZone: string): LocalParts {
  const parts: Record<string, number> = {}
  for (const part of format(timeZone).formatToParts(at)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour % 24, minute: parts.minute }
}

/** O dia no fuso da pessoa, como os hábitos contam no navegador: "2026-12-19". */
export function localDay(at: number, timeZone: string): string {
  const { year, month, day } = localParts(at, timeZone)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Espera entre uma tentativa de envio e a seguinte, e quantas vezes insistir, no máximo. */
export const RETRY_AFTER_MS = 5 * 60_000
export const MAX_RETRIES = 3

/**
 * Quando reenviar um lembrete que o serviço de push não aceitou, ou `null` para desistir.
 * Insiste até `MAX_RETRIES` vezes e nunca depois que o dia da pessoa virou: o lembrete de
 * hoje não sai amanhã, e a próxima ocorrência cuida do dia seguinte.
 */
export function retryAt(now: number, retries: number, timeZone: string): number | null {
  if (retries >= MAX_RETRIES) return null
  const at = now + RETRY_AFTER_MS
  return localDay(at, timeZone) === localDay(now, timeZone) ? at : null
}

/** O instante em que o relógio do fuso mostra essa data e hora. Na hora que não existe (troca de horário), cai perto dela. */
function zonedInstant(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): number {
  const wanted = Date.UTC(year, month - 1, day, hour, minute)
  let at = wanted
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const seen = localParts(at, timeZone)
    const drift = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute) - wanted
    if (drift === 0) break
    at -= drift
  }
  return at
}

/**
 * A próxima vez, depois de `now`, em que o fuso mostra `time` ("21:00") num dos `days` da
 * semana (0 é domingo). Sem `days`, qualquer dia.
 */
export function nextOccurrence(now: number, time: string, timeZone: string, days?: readonly number[]): number {
  const [hour, minute] = time.split(':').map(Number)
  const today = localParts(now, timeZone)
  // Uma semana e um dia: o dia escolhido de hoje pode já ter passado da hora.
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + ahead))
    if (days && !days.includes(date.getUTCDay())) continue
    const at = zonedInstant(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour, minute, timeZone)
    if (at > now) return at
  }
  // Só sem nenhum dia válido, o que a entrada já recusa: amanhã, como antes.
  return nextOccurrence(now, time, timeZone)
}
