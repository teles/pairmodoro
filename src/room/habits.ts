import { useSyncExternalStore } from 'react'
import { isValidSlug } from '@shared/names'
import { MAX_GOAL_LENGTH } from '@shared/protocol'
import { reminderDone, removeReminder } from './push'

/**
 * Hábitos: compromissos que se repetem, como "Leitura · 1 pomodoro por dia". Ficam só neste
 * navegador, sem conta. Cada hábito tem uma sala fixa, que dá para compartilhar, e conta os
 * focos que terminam pelo relógio nela, dia a dia.
 */

const STORAGE = 'pairmodoro:habits'
const CHANGED = 'pairmodoro:habits-changed'
const STARTING = 'pairmodoro:habit-start:'

export const MAX_HABITS = 3
export const MAX_HABIT_NAME = 40
export const MAX_PER_DAY = 4
/** Quantos dias a página inicial mostra em quadradinhos. */
export const HABIT_DAYS = 14
/** Dias guardados: bem mais do que a página mostra, para a sequência não ter teto curto. */
const KEEP_DAYS = 400

export interface Habit {
  id: string
  name: string
  /** Pomodoros por dia para o dia contar como feito, de 1 a `MAX_PER_DAY`. */
  perDay: number
  createdAt: number
  /** A sala fixa do hábito. `null` até o primeiro "Começar", ou depois que ela expirou. */
  room: { slug: string; name: string } | null
  /** Pomodoros feitos por dia, pela data daqui (AAAA-MM-DD). */
  days: Record<string, number>
  /**
   * O último contador de focos visto na sala, de quem é ele e em que sala. A sala conta por
   * pessoa desde que ela entrou; o hábito soma só o que mudou desde a última vez.
   */
  seen: { slug: string; memberId: string; count: number } | null
  /** Lembrete no servidor: o código dele, a hora ("21:00") e os dias. Hábitos antigos não têm o campo. */
  reminder?: HabitReminder | null
}

export interface HabitReminder {
  id: string
  time: string
  /**
   * Dias da semana do lembrete, de 0 (domingo) a 6 (sábado), em ordem. Falta nos lembretes
   * guardados antes de existir a escolha: esses lembram todo dia e não sabem abrir a sala.
   */
  days?: number[]
}

/** Todos os dias da semana, de domingo a sábado. */
export const EVERY_DAY: readonly number[] = [0, 1, 2, 3, 4, 5, 6]

/** Os dias do lembrete: todos, nos lembretes de antes da escolha. */
export function reminderDays(reminder: HabitReminder): number[] {
  return reminder.days ?? [...EVERY_DAY]
}

export type DayState = 'done' | 'partial' | 'none'

/** Só as contagens que fazem sentido: um dia estragado sai sozinho, sem levar o histórico do hábito junto. */
function cleanDays(days: Record<string, unknown>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(days).filter((entry): entry is [string, number] => {
      const count = entry[1]
      return typeof count === 'number' && Number.isFinite(count) && count >= 0
    }),
  )
}

function valid(item: unknown): item is Habit {
  if (!item || typeof item !== 'object') return false
  const habit = item as Partial<Habit>
  return (
    typeof habit.id === 'string' &&
    typeof habit.name === 'string' &&
    habit.name.length > 0 &&
    typeof habit.perDay === 'number' &&
    habit.perDay >= 1 &&
    habit.perDay <= MAX_PER_DAY &&
    typeof habit.createdAt === 'number' &&
    (habit.room === null || (typeof habit.room === 'object' && isValidSlug(habit.room?.slug ?? ''))) &&
    typeof habit.days === 'object' &&
    habit.days !== null
  )
}

function validDays(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 7 &&
    value.every((day, index) => Number.isInteger(day) && day >= 0 && day <= 6 && (index === 0 || day > value[index - 1]))
  )
}

function validReminder(value: unknown): value is HabitReminder {
  const reminder = value as { id?: unknown; time?: unknown; days?: unknown } | null | undefined
  return (
    typeof reminder?.id === 'string' &&
    /^[0-9a-f]{32}$/.test(reminder.id) &&
    typeof reminder.time === 'string' &&
    /^\d{2}:\d{2}$/.test(reminder.time) &&
    (reminder.days === undefined || validDays(reminder.days))
  )
}

let cache: { raw: string | null; habits: Habit[] } = { raw: null, habits: [] }

/** Os hábitos guardados, na ordem em que foram criados. Lixo de outra versão é ignorado. */
export function loadHabits(): Habit[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STORAGE)
  } catch {
    return []
  }
  // A mesma lista enquanto nada muda: `useSyncExternalStore` compara por referência.
  if (raw === cache.raw) return cache.habits
  let habits: Habit[] = []
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]')
    habits = Array.isArray(parsed)
      ? parsed
          .filter(valid)
          .map((habit) => ({ ...habit, days: cleanDays(habit.days), seen: habit.seen ?? null, reminder: validReminder(habit.reminder) ? habit.reminder : null }))
          .slice(0, MAX_HABITS)
      : []
  } catch {
    habits = []
  }
  cache = { raw, habits }
  return habits
}

function save(habits: Habit[]): void {
  try {
    if (habits.length === 0) localStorage.removeItem(STORAGE)
    else localStorage.setItem(STORAGE, JSON.stringify(habits))
  } catch {
    // Sem espaço ou sem permissão: fica como estava.
  }
  window.dispatchEvent(new Event(CHANGED))
}

function update(id: string, change: (habit: Habit) => Habit): void {
  save(loadHabits().map((habit) => (habit.id === id ? change(habit) : habit)))
}

function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_HABIT_NAME)
}

/**
 * Um emoji no começo do nome: uma bandeira, ou uma figura com o seletor de variação, o tom
 * de pele e as junções que formam um emoji só (👩‍💻).
 */
const LEADING_EMOJI =
  /^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)/u

/**
 * O emoji fica guardado no próprio nome ("📚 Leitura"), para aparecer em todo lugar que já
 * mostra o nome: cartão, sala, lembrete. O formulário separa os dois para editar.
 */
export function splitHabitName(name: string): { emoji: string; text: string } {
  const emoji = LEADING_EMOJI.exec(name)?.[0] ?? ''
  return { emoji, text: name.slice(emoji.length).trimStart() }
}

export function joinHabitName(emoji: string, text: string): string {
  return emoji ? `${emoji} ${text.trim()}` : text
}

function clampPerDay(perDay: number): number {
  return Math.min(MAX_PER_DAY, Math.max(1, Math.round(perDay)))
}

function newId(): string {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
}

/** Cria um hábito. Devolve `null` com o nome vazio ou com a lista cheia. */
export function addHabit(input: { name: string; perDay: number }, now = Date.now()): Habit | null {
  const name = cleanName(input.name)
  const habits = loadHabits()
  if (!name || habits.length >= MAX_HABITS) return null
  const habit: Habit = { id: newId(), name, perDay: clampPerDay(input.perDay), createdAt: now, room: null, days: {}, seen: null }
  save([...habits, habit])
  return habit
}

export function editHabit(id: string, input: { name: string; perDay: number }): void {
  const name = cleanName(input.name)
  if (!name) return
  update(id, (habit) => ({ ...habit, name, perDay: clampPerDay(input.perDay) }))
}

export function removeHabit(id: string): void {
  const reminder = loadHabits().find((habit) => habit.id === id)?.reminder
  if (reminder) void removeReminder(reminder.id)
  save(loadHabits().filter((habit) => habit.id !== id))
}

/** Guarda (ou tira, com `null`) o lembrete que o servidor criou para o hábito. */
export function setHabitReminder(id: string, reminder: HabitReminder | null): void {
  update(id, (habit) => ({ ...habit, reminder }))
}

/** Liga o hábito à sala que o "Começar" acabou de criar. */
export function linkHabitRoom(id: string, room: { slug: string; name: string }): void {
  update(id, (habit) => ({ ...habit, room: { slug: room.slug, name: room.name }, seen: null }))
}

export function habitForRoom(slug: string, habits = loadHabits()): Habit | null {
  return habits.find((habit) => habit.room?.slug === slug) ?? null
}

/** Meta de sala que o hábito manda ao criar a sala: o próprio nome. */
export function habitGoal(habit: Habit): string {
  return habit.name.slice(0, MAX_GOAL_LENGTH)
}

/** A data daqui, AAAA-MM-DD. */
export function dayKey(at: number | Date): string {
  const date = new Date(at)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Meio-dia de `days` dias atrás: longe da meia-noite, a troca de horário de verão não pula dia. */
function daysAgo(now: number, days: number): Date {
  const date = new Date(now)
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() - days)
  return date
}

function trim(days: Record<string, number>): Record<string, number> {
  const keys = Object.keys(days).sort()
  if (keys.length <= KEEP_DAYS) return days
  return Object.fromEntries(keys.slice(-KEEP_DAYS).map((key) => [key, days[key]]))
}

/**
 * Soma no hábito da sala os focos que a sala contou para esta pessoa desde a última vez.
 * Chamada a cada estado que chega da sala; só grava quando algo mudou.
 */
export function recordHabitProgress(slug: string, memberId: string, count: number, now = Date.now()): void {
  const habit = habitForRoom(slug)
  if (!habit) return
  const seen = habit.seen
  const same = seen !== null && seen.slug === slug && seen.memberId === memberId
  if (same && seen.count === count) return
  // Pessoa nova na sala começa do zero: o que ela já tiver ao ser vista pela primeira vez é novo.
  const added = same ? Math.max(0, count - seen.count) : count
  const key = dayKey(now)
  update(habit.id, (current) => ({
    ...current,
    seen: { slug, memberId, count },
    days: added > 0 ? trim({ ...current.days, [key]: (current.days[key] ?? 0) + added }) : current.days,
  }))
  // A meta de hoje acabou de ser cumprida: o lembrete de hoje não precisa sair.
  const before = doneOn(habit, key)
  if (habit.reminder && before < habit.perDay && before + added >= habit.perDay) void reminderDone(habit.reminder.id, key)
}

export function doneOn(habit: Habit, key: string): number {
  return habit.days[key] ?? 0
}

export function dayState(habit: Habit, key: string): DayState {
  const done = doneOn(habit, key)
  return done >= habit.perDay ? 'done' : done > 0 ? 'partial' : 'none'
}

/** Pomodoros feitos hoje. */
export function today(habit: Habit, now = Date.now()): number {
  return doneOn(habit, dayKey(now))
}

/**
 * Dias seguidos com a meta cumprida, terminando hoje. Enquanto o dia de hoje não fecha, a
 * sequência vem até ontem: só deixar de fazer até o fim do dia a quebra.
 */
export function streak(habit: Habit, now = Date.now()): number {
  let back = dayState(habit, dayKey(now)) === 'done' ? 0 : 1
  let count = 0
  while (count < KEEP_DAYS && dayState(habit, dayKey(daysAgo(now, back))) === 'done') {
    count += 1
    back += 1
  }
  return count
}

/** Os últimos dias, do mais antigo para hoje. */
export function lastDays(habit: Habit, now = Date.now(), length = HABIT_DAYS): { key: string; state: DayState; today: boolean }[] {
  return Array.from({ length }, (_, index) => {
    const back = length - 1 - index
    const key = dayKey(daysAgo(now, back))
    return { key, state: dayState(habit, key), today: back === 0 }
  })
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

/** Os hábitos, atualizados quando mudam nesta aba ou em outra. */
export function useHabits(): Habit[] {
  return useSyncExternalStore(subscribe, loadHabits, () => [])
}

/** O hábito desta sala, se ela for a sala fixa de um. */
export function useHabitForRoom(slug: string): Habit | null {
  return habitForRoom(slug, useHabits())
}

/**
 * O "Começar" de um hábito pode cair numa sala que terminou a sessão de ontem. Ele deixa
 * um recado para a sala voltar ao começo ao abrir, sem pedir mais um clique.
 */
export function markHabitStart(slug: string): void {
  try {
    sessionStorage.setItem(STARTING + slug, '1')
  } catch {
    // Sem armazenamento: a sala abre como estiver.
  }
}

/** Lê e apaga o recado do "Começar". */
export function takeHabitStart(slug: string): boolean {
  try {
    const marked = sessionStorage.getItem(STARTING + slug) === '1'
    sessionStorage.removeItem(STARTING + slug)
    return marked
  } catch {
    return false
  }
}
