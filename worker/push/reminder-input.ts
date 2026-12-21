/** O que chega para criar ou trocar um lembrete, conferido. Fica à parte do objeto para os testes rodarem fora do Worker. */
import { cleanText } from '../../shared/room.ts'
import { isTime, isTimeZone } from './schedule.ts'
import { isPushLocale, type PushLocale } from './text.ts'
import { parseTarget, type PushTarget } from './webpush.ts'

export const MAX_REMINDER_NAME = 40

export interface ReminderInput {
  target: PushTarget
  time: string
  timeZone: string
  name: string
  locale: PushLocale
  /** O código do hábito no navegador: o clique no aviso abre a sala dele. Lembretes antigos não têm. */
  habit?: string
  /** Dias da semana do lembrete, de 0 (domingo) a 6 (sábado), em ordem. Sem o campo, todo dia. */
  days?: number[]
}

/** Código do hábito, como o navegador gera (um UUID, ou hora e sorteio onde não há `randomUUID`). */
const HABIT_ID = /^[A-Za-z0-9.-]{1,64}$/

/** De 1 a 7 dias da semana, sem repetir. Sem o campo, todos. Lista vazia ou estranha não passa. */
function parseDays(value: unknown): number[] | undefined | null {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length === 0 || value.length > 7) return null
  if (!value.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) return null
  const days = [...new Set(value as number[])].sort((a, b) => a - b)
  return days.length === value.length ? days : null
}

/** Confere o corpo de criar ou trocar um lembrete. */
export function parseReminderInput(body: unknown): ReminderInput | null {
  if (typeof body !== 'object' || body === null) return null
  const { target, time, timeZone, name, locale, habit, days } = body as Record<string, unknown>
  const parsed = parseTarget(target)
  const cleanName = cleanText(name, MAX_REMINDER_NAME)
  if (!parsed || !isTime(time) || !isTimeZone(timeZone) || !cleanName || !isPushLocale(locale)) return null
  if (habit !== undefined && (typeof habit !== 'string' || !HABIT_ID.test(habit))) return null
  const weekDays = parseDays(days)
  if (weekDays === null) return null
  return {
    target: parsed,
    time,
    timeZone,
    name: cleanName,
    locale,
    ...(typeof habit === 'string' && { habit }),
    ...(weekDays && { days: weekDays }),
  }
}

/** Para onde o clique no aviso leva: a sala do hábito, ou a página inicial nos lembretes antigos. */
export function reminderUrl(habit: string | undefined): string {
  return habit ? `/h/${encodeURIComponent(habit)}` : '/'
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && DAY.test(value)
}
