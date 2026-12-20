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
}

/** Confere o corpo de criar ou trocar um lembrete. */
export function parseReminderInput(body: unknown): ReminderInput | null {
  if (typeof body !== 'object' || body === null) return null
  const { target, time, timeZone, name, locale } = body as Record<string, unknown>
  const parsed = parseTarget(target)
  const cleanName = cleanText(name, MAX_REMINDER_NAME)
  if (!parsed || !isTime(time) || !isTimeZone(timeZone) || !cleanName || !isPushLocale(locale)) return null
  return { target: parsed, time, timeZone, name: cleanName, locale }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && DAY.test(value)
}
