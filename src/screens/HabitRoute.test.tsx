import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomPreview } from '@shared/preview'
import { createRoom, getRoomPreview } from '../api/client'
import { addHabit, linkHabitRoom, loadHabits, takeHabitStart } from '../room/habits'
import { hasJoined, saveProfile } from '../room/identity'
import { renderApp } from '../test/render'
import { HabitRoute } from './HabitRoute'

vi.mock('../api/client', () => ({
  getRoomPreview: vi.fn(),
  createRoom: vi.fn(),
}))

const preview = vi.mocked(getRoomPreview)
const create = vi.mocked(createRoom)

function readingHabit() {
  const habit = addHabit({ name: 'Leitura', perDay: 1 })
  if (!habit) throw new Error('hábito não criado')
  return habit
}

describe('clique no lembrete do hábito (/h/:id)', () => {
  beforeEach(() => {
    preview.mockReset()
    create.mockReset()
    saveProfile({ name: 'Ana', color: 'tomato' })
  })

  it('volta para a sala fixa do hábito, já dentro dela', async () => {
    const habit = readingHabit()
    linkHabitRoom(habit.id, { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' })
    preview.mockResolvedValue({ slug: 'lontra-calma-k7m2xq' } as RoomPreview)
    const { history } = renderApp(<HabitRoute id={habit.id} />, { path: `/h/${habit.id}` })
    expect(screen.getByText('Abrindo a sala…')).toBeInTheDocument()

    await waitFor(() => expect(history.at(-1)).toBe('/r/lontra-calma-k7m2xq'))
    expect(create).not.toHaveBeenCalled()
    // Entra direto, como pelo botão do cartão: quem já tem apelido não passa pela antessala.
    expect(hasJoined('lontra-calma-k7m2xq')).toBe(true)
    expect(takeHabitStart('lontra-calma-k7m2xq')).toBe(true)
  })

  it('cria outra sala quando a do hábito expirou, com o nome do hábito como meta', async () => {
    const habit = readingHabit()
    linkHabitRoom(habit.id, { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' })
    preview.mockResolvedValue(null)
    create.mockResolvedValue({ slug: 'garca-tranquila-p3n8wd', name: 'Garça Tranquila' })
    const { history } = renderApp(<HabitRoute id={habit.id} />, { path: `/h/${habit.id}` })

    await waitFor(() => expect(history.at(-1)).toBe('/r/garca-tranquila-p3n8wd'))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ goal: 'Leitura', source: 'habit', rhythm: 'short' }))
    expect(loadHabits()[0].room).toEqual({ slug: 'garca-tranquila-p3n8wd', name: 'Garça Tranquila' })
  })

  it('hábito que não está neste navegador cai na página inicial', async () => {
    const { history } = renderApp(<HabitRoute id="hábito-de-outro-aparelho" />, { path: '/h/x' })
    await waitFor(() => expect(history.at(-1)).toBe('/'))
    expect(preview).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('sem rede, mostra o erro e tenta de novo', async () => {
    const habit = readingHabit()
    create.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ slug: 'garca-tranquila-p3n8wd', name: 'Garça Tranquila' })
    const { user, history } = renderApp(<HabitRoute id={habit.id} />, { path: `/h/${habit.id}` })
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(history.at(-1)).toBe('/r/garca-tranquila-p3n8wd'))
    expect(create).toHaveBeenCalledTimes(2)
  })
})
