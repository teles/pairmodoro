import { describe, expect, it } from 'vitest'
import {
  addHabit,
  dayKey,
  editHabit,
  habitForRoom,
  joinHabitName,
  lastDays,
  linkHabitRoom,
  loadHabits,
  markHabitStart,
  MAX_HABITS,
  recordHabitProgress,
  removeHabit,
  splitHabitName,
  streak,
  takeHabitStart,
  today,
} from './habits'

/** Sexta-feira, 18 de dezembro de 2026, 15h daqui. */
const NOW = new Date(2026, 11, 18, 15, 0, 0).getTime()
const DAY = 24 * 60 * 60 * 1000
const ROOM = { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' }

function leitura(perDay = 1) {
  const habit = addHabit({ name: '  Leitura   do dia ', perDay }, NOW)
  if (!habit) throw new Error('hábito não criado')
  linkHabitRoom(habit.id, ROOM)
  return habit.id
}

describe('hábitos', () => {
  it('guarda nome limpo e meta entre 1 e 4', () => {
    addHabit({ name: 'Leitura   do dia', perDay: 9 }, NOW)
    expect(loadHabits()).toMatchObject([{ name: 'Leitura do dia', perDay: 4, room: null, days: {} }])
    expect(addHabit({ name: '   ', perDay: 1 }, NOW)).toBeNull()
  })

  it(`aceita até ${MAX_HABITS} hábitos`, () => {
    for (const name of ['Leitura', 'Inglês', 'Violão']) addHabit({ name, perDay: 1 }, NOW)
    expect(addHabit({ name: 'Corrida', perDay: 1 }, NOW)).toBeNull()
    expect(loadHabits()).toHaveLength(MAX_HABITS)
  })

  it('edita e apaga', () => {
    const id = leitura()
    editHabit(id, { name: 'Leitura da noite', perDay: 2 })
    expect(loadHabits()[0]).toMatchObject({ name: 'Leitura da noite', perDay: 2, room: ROOM })
    removeHabit(id)
    expect(loadHabits()).toEqual([])
    expect(localStorage.getItem('pairmodoro:habits')).toBeNull()
  })

  it('ignora o que não parece um hábito', () => {
    localStorage.setItem('pairmodoro:habits', JSON.stringify([{ id: 'x', name: 'Leitura', perDay: 7 }, 'lixo']))
    expect(loadHabits()).toEqual([])
    localStorage.setItem('pairmodoro:habits', '{quebrado')
    expect(loadHabits()).toEqual([])
  })

  it('tira só a contagem de dia estragada e mantém o hábito com o resto do histórico', () => {
    const base = { id: 'x', name: 'Leitura', perDay: 1, createdAt: NOW, room: null }
    const days = { '2026-12-16': 2, '2026-12-17': '5', '2026-12-18': -1, '2026-12-19': null, '2026-12-20': 0 }
    localStorage.setItem('pairmodoro:habits', JSON.stringify([{ ...base, days }]))
    const [habit] = loadHabits()
    expect(habit).toMatchObject({ id: 'x', name: 'Leitura' })
    expect(habit.days).toEqual({ '2026-12-16': 2, '2026-12-20': 0 })
  })

  it('sem nenhuma contagem de dia, o hábito não serve', () => {
    const base = { id: 'x', name: 'Leitura', perDay: 1, createdAt: NOW, room: null }
    localStorage.setItem('pairmodoro:habits', JSON.stringify([{ ...base, days: null }]))
    expect(loadHabits()).toEqual([])
  })
})

describe('progresso que vem da sala', () => {
  it('soma só os focos novos de quem está na sala', () => {
    leitura(2)
    recordHabitProgress(ROOM.slug, 'm1', 0, NOW)
    expect(today(loadHabits()[0], NOW)).toBe(0)
    recordHabitProgress(ROOM.slug, 'm1', 1, NOW)
    recordHabitProgress(ROOM.slug, 'm1', 1, NOW)
    expect(today(loadHabits()[0], NOW)).toBe(1)
    recordHabitProgress(ROOM.slug, 'm1', 2, NOW)
    expect(today(loadHabits()[0], NOW)).toBe(2)
  })

  it('quem volta para a sala como pessoa nova começa do zero', () => {
    leitura()
    recordHabitProgress(ROOM.slug, 'm1', 3, NOW - DAY)
    recordHabitProgress(ROOM.slug, 'm4', 0, NOW)
    recordHabitProgress(ROOM.slug, 'm4', 1, NOW)
    const habit = loadHabits()[0]
    expect(habit.days).toEqual({ [dayKey(NOW - DAY)]: 3, [dayKey(NOW)]: 1 })
  })

  it('não mexe em nada numa sala que não é de hábito', () => {
    leitura()
    const before = localStorage.getItem('pairmodoro:habits')
    recordHabitProgress('coruja-sabia-p3n8vw', 'm1', 5, NOW)
    expect(localStorage.getItem('pairmodoro:habits')).toBe(before)
    expect(habitForRoom('coruja-sabia-p3n8vw')).toBeNull()
  })
})

describe('sequência e quadradinhos', () => {
  function withDays(days: Record<string, number>, perDay = 1) {
    leitura(perDay)
    const [habit] = loadHabits()
    localStorage.setItem('pairmodoro:habits', JSON.stringify([{ ...habit, days }]))
    return loadHabits()[0]
  }

  it('conta os dias seguidos até hoje', () => {
    const habit = withDays({ [dayKey(NOW)]: 1, [dayKey(NOW - DAY)]: 1, [dayKey(NOW - 2 * DAY)]: 2, [dayKey(NOW - 4 * DAY)]: 1 })
    expect(streak(habit, NOW)).toBe(3)
  })

  it('hoje ainda em aberto não quebra a sequência', () => {
    const habit = withDays({ [dayKey(NOW)]: 1, [dayKey(NOW - DAY)]: 2, [dayKey(NOW - 2 * DAY)]: 2 }, 2)
    expect(streak(habit, NOW)).toBe(2)
  })

  it('um dia sem fazer zera', () => {
    const habit = withDays({ [dayKey(NOW - 2 * DAY)]: 1 })
    expect(streak(habit, NOW)).toBe(0)
  })

  it('mostra as duas últimas semanas, com hoje por último', () => {
    const habit = withDays({ [dayKey(NOW)]: 1, [dayKey(NOW - 13 * DAY)]: 1, [dayKey(NOW - 14 * DAY)]: 1 })
    const days = lastDays(habit, NOW)
    expect(days).toHaveLength(14)
    expect(days[0]).toEqual({ key: dayKey(NOW - 13 * DAY), state: 'done', today: false })
    expect(days[13]).toEqual({ key: dayKey(NOW), state: 'done', today: true })
    expect(days.filter((day) => day.state === 'done')).toHaveLength(2)
  })

  it('dia com parte da meta fica pela metade', () => {
    const habit = withDays({ [dayKey(NOW)]: 1 }, 2)
    expect(lastDays(habit, NOW).at(-1)?.state).toBe('partial')
  })
})

describe('recado do "Começar"', () => {
  it('vale uma vez só', () => {
    markHabitStart(ROOM.slug)
    expect(takeHabitStart(ROOM.slug)).toBe(true)
    expect(takeHabitStart(ROOM.slug)).toBe(false)
  })
})

describe('emoji no nome', () => {
  it('separa o emoji do começo do nome', () => {
    expect(splitHabitName('📚 Leitura')).toEqual({ emoji: '📚', text: 'Leitura' })
    expect(splitHabitName('📚Leitura')).toEqual({ emoji: '📚', text: 'Leitura' })
    expect(splitHabitName('✍️ Escrita')).toEqual({ emoji: '✍️', text: 'Escrita' })
    expect(splitHabitName('👍🏽 Treino')).toEqual({ emoji: '👍🏽', text: 'Treino' })
    expect(splitHabitName('👩‍💻 Código')).toEqual({ emoji: '👩‍💻', text: 'Código' })
    expect(splitHabitName('🇧🇷 Português')).toEqual({ emoji: '🇧🇷', text: 'Português' })
  })

  it('sem emoji no começo, o nome fica inteiro', () => {
    expect(splitHabitName('Leitura 📚')).toEqual({ emoji: '', text: 'Leitura 📚' })
    expect(splitHabitName('3 páginas')).toEqual({ emoji: '', text: '3 páginas' })
    expect(splitHabitName('')).toEqual({ emoji: '', text: '' })
  })

  it('junta emoji e texto com um espaço', () => {
    expect(joinHabitName('📚', ' Leitura ')).toBe('📚 Leitura')
    expect(joinHabitName('', 'Leitura')).toBe('Leitura')
    expect(splitHabitName(joinHabitName('🧘', 'Meditar'))).toEqual({ emoji: '🧘', text: 'Meditar' })
  })
})
