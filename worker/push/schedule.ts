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

/** A próxima vez, depois de `now`, em que o fuso mostra `time` ("21:00"). */
export function nextOccurrence(now: number, time: string, timeZone: string): number {
  const [hour, minute] = time.split(':').map(Number)
  const today = localParts(now, timeZone)
  const at = zonedInstant(today.year, today.month, today.day, hour, minute, timeZone)
  if (at > now) return at
  const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1))
  return zonedInstant(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), hour, minute, timeZone)
}
