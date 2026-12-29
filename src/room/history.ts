import { useSyncExternalStore } from 'react'
import { isValidSlug } from '@shared/names'
import { dayKey } from './habits'

/**
 * Histórico de pomodoros de quem usa: quantos focos a pessoa colheu em cada dia, em qualquer
 * sala, sozinha ou com gente. Fica só neste navegador, sem conta, como os hábitos, e conta pela
 * mesma regra da colheita: o foco terminou pelo relógio com a pessoa na sala.
 */

const STORAGE = 'pairmodoro:history'
const CHANGED = 'pairmodoro:history-changed'

/** Dias guardados um a um. O total segue contando o que já saiu daqui. */
const KEEP_DAYS = 400
/** Salas de que o histórico lembra o último contador visto. */
const KEEP_ROOMS = 12
/** Semanas do mapa na página inicial, no computador. No celular aparecem as últimas 12. */
export const HISTORY_WEEKS = 16
export const HISTORY_WEEKS_NARROW = 12

export interface DayTotal {
  /** Pomodoros colhidos. */
  count: number
  /** Tempo de foco deles, em milissegundos. */
  ms: number
}

export interface FocusHistory {
  /** Pomodoros por dia, pela data daqui (AAAA-MM-DD). */
  days: Record<string, DayTotal>
  /** Tudo desde o começo, incluídos os dias que já saíram de `days`. */
  total: DayTotal
  /** Quando o primeiro pomodoro entrou no histórico. */
  since: number | null
  /**
   * O último contador de focos visto em cada sala, e de quem. A sala conta por pessoa desde
   * que ela entrou; o histórico soma só o que mudou desde a última vez.
   */
  seen: Record<string, { memberId: string; count: number; at: number }>
}

const EMPTY: FocusHistory = { days: {}, total: { count: 0, ms: 0 }, since: null, seen: {} }

function isTotal(value: unknown): value is DayTotal {
  const total = value as Partial<DayTotal> | null
  return (
    typeof total === 'object' &&
    total !== null &&
    Number.isInteger(total.count) &&
    (total.count ?? -1) >= 0 &&
    typeof total.ms === 'number' &&
    Number.isFinite(total.ms) &&
    total.ms >= 0
  )
}

/** O que estava guardado, sem o que não parecer um histórico: lixo de outra versão é ignorado. */
function parse(raw: string | null): FocusHistory {
  if (!raw) return EMPTY
  try {
    const stored = JSON.parse(raw) as Partial<FocusHistory> | null
    if (!stored || typeof stored !== 'object') return EMPTY
    const days: Record<string, DayTotal> = {}
    for (const [key, value] of Object.entries(stored.days ?? {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && isTotal(value) && value.count > 0) days[key] = { count: value.count, ms: value.ms }
    }
    const seen: FocusHistory['seen'] = {}
    for (const [slug, value] of Object.entries(stored.seen ?? {})) {
      if (isValidSlug(slug) && typeof value?.memberId === 'string' && Number.isInteger(value.count) && typeof value.at === 'number') {
        seen[slug] = { memberId: value.memberId, count: value.count, at: value.at }
      }
    }
    return {
      days,
      total: isTotal(stored.total) ? { count: stored.total.count, ms: stored.total.ms } : { count: 0, ms: 0 },
      since: typeof stored.since === 'number' ? stored.since : null,
      seen,
    }
  } catch {
    return EMPTY
  }
}

let cache: { raw: string | null; history: FocusHistory } = { raw: null, history: EMPTY }

export function loadHistory(): FocusHistory {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STORAGE)
  } catch {
    return EMPTY
  }
  // O mesmo objeto enquanto nada muda: `useSyncExternalStore` compara por referência.
  if (raw !== cache.raw) cache = { raw, history: parse(raw) }
  return cache.history
}

function save(history: FocusHistory): void {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(history))
  } catch {
    // Sem espaço ou sem permissão: fica como estava.
  }
  window.dispatchEvent(new Event(CHANGED))
}

function keepLast<T>(entries: Record<string, T>, keep: number, order: (key: string, value: T) => number | string): Record<string, T> {
  const keys = Object.keys(entries)
  if (keys.length <= keep) return entries
  const sorted = keys.sort((a, b) => {
    const left = order(a, entries[a])
    const right = order(b, entries[b])
    return left < right ? -1 : left > right ? 1 : 0
  })
  return Object.fromEntries(sorted.slice(-keep).map((key) => [key, entries[key]]))
}

/**
 * Soma no histórico os focos que a sala contou para esta pessoa desde a última vez. Chamada a
 * cada estado que chega da sala; só grava quando o contador mudou.
 *
 * Na primeira vez que uma sala é vista, o contador só vira ponto de partida: o que a pessoa já
 * tinha ali foi feito antes, não se sabe em que dia, e não entra como se fosse de hoje.
 */
export function recordFocus(slug: string, memberId: string, count: number, focusMs: number, now = Date.now()): void {
  const history = loadHistory()
  const last = history.seen[slug]
  const same = last !== undefined && last.memberId === memberId
  if (same && last.count === count) return
  const added = same ? Math.max(0, count - last.count) : 0
  const seen = keepLast({ ...history.seen, [slug]: { memberId, count, at: now } }, KEEP_ROOMS, (_, value) => value.at)
  if (added === 0) return save({ ...history, seen })

  const key = dayKey(now)
  const day = history.days[key] ?? { count: 0, ms: 0 }
  save({
    days: keepLast({ ...history.days, [key]: { count: day.count + added, ms: day.ms + added * focusMs } }, KEEP_DAYS, (name) => name),
    total: { count: history.total.count + added, ms: history.total.ms + added * focusMs },
    since: history.since ?? now,
    seen,
  })
}

/** Meio-dia do dia que fica `offset` dias depois de `from`: longe da meia-noite, o horário de verão não pula dia. */
function shift(from: number | Date, offset: number): Date {
  const date = new Date(from)
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + offset)
  return date
}

export function totalOn(history: FocusHistory, key: string): DayTotal {
  return history.days[key] ?? { count: 0, ms: 0 }
}

/** Quantos dias atrás a semana começou. `weekStart`: 0 é domingo, 1 é segunda. */
function daysIntoWeek(now: number, weekStart: number): number {
  return (new Date(now).getDay() - weekStart + 7) % 7
}

/** O que foi feito na semana de `now`, do primeiro dia dela até hoje. */
export function weekTotal(history: FocusHistory, now: number, weekStart: number): DayTotal {
  const total = { count: 0, ms: 0 }
  for (let back = daysIntoWeek(now, weekStart); back >= 0; back -= 1) {
    const day = totalOn(history, dayKey(shift(now, -back)))
    total.count += day.count
    total.ms += day.ms
  }
  return total
}

export interface HistoryDay {
  key: string
  date: Date
  count: number
  /** De 0 (nada) a 4 (quatro pomodoros ou mais, uma sessão longa inteira). */
  level: 0 | 1 | 2 | 3 | 4
  today: boolean
  /** Dia que ainda não chegou, no fim da semana atual. */
  future: boolean
}

function level(count: number): HistoryDay['level'] {
  return Math.min(4, Math.max(0, count)) as HistoryDay['level']
}

function historyDay(history: FocusHistory, date: Date, todayKey: string): HistoryDay {
  const key = dayKey(date)
  const count = totalOn(history, key).count
  return { key, date, count, level: level(count), today: key === todayKey, future: key > todayKey }
}

/** As últimas semanas, da mais antiga para a atual, cada uma com os sete dias na ordem do idioma. */
export function historyWeeks(history: FocusHistory, now: number, weeks: number, weekStart: number): HistoryDay[][] {
  const todayKey = dayKey(now)
  const first = -daysIntoWeek(now, weekStart) - (weeks - 1) * 7
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => historyDay(history, shift(now, first + week * 7 + day), todayKey)),
  )
}

/** Os últimos dias, do mais antigo para hoje. */
export function lastHistoryDays(history: FocusHistory, now: number, length = 7): HistoryDay[] {
  const todayKey = dayKey(now)
  return Array.from({ length }, (_, index) => historyDay(history, shift(now, index - length + 1), todayKey))
}

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE || event.key === null) listener()
  }
  window.addEventListener(CHANGED, listener)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(CHANGED, listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** O histórico, atualizado quando muda nesta aba ou em outra. */
export function useHistory(): FocusHistory {
  return useSyncExternalStore(subscribe, loadHistory, () => EMPTY)
}
