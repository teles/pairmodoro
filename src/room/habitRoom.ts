import { RHYTHMS, type RhythmId } from '@shared/protocol'
import { createRoom, getRoomPreview } from '../api/client'
import type { Locale } from '../i18n'
import { habitGoal, linkHabitRoom, markHabitStart, type Habit } from './habits'
import { browserKey, loadProfile, markJoined } from './identity'

/** Ritmo da sala que o hábito cria: a sessão longa quando a meta do dia cabe nela. */
export function habitRhythm(habit: Habit, demo: boolean): RhythmId {
  if (demo) return 'demo'
  return habit.perDay >= RHYTHMS.long.cycles ? 'long' : 'short'
}

/**
 * Prepara a sala fixa do hábito e devolve o endereço dela: a que ele já tem, se ainda existe,
 * ou uma nova com o nome do hábito como meta. Serve ao botão do cartão e ao clique no lembrete.
 */
export async function openHabitRoom(habit: Habit, options: { locale: Locale; demo: boolean }): Promise<string> {
  let slug = habit.room && (await getRoomPreview(habit.room.slug)) ? habit.room.slug : null
  if (!slug) {
    const room = await createRoom({
      rhythm: habitRhythm(habit, options.demo),
      locale: options.locale,
      ownerKey: browserKey(),
      goal: habitGoal(habit),
      source: 'habit',
    })
    linkHabitRoom(habit.id, room)
    slug = room.slug
  }
  markHabitStart(slug)
  // Quem já tem apelido entra direto; quem não tem passa pela antessala para dizer um.
  if (loadProfile()) markJoined(slug, true)
  return slug
}
