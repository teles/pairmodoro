import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addHabit, linkHabitRoom, loadHabits, recordHabitProgress, removeHabit, setHabitReminder } from '../room/habits'
import { saveProfile } from '../room/identity'
import { askPermission, reminderDone, removeReminder, saveReminder, usePushAvailable } from '../room/push'
import { renderApp } from '../test/render'
import { Home } from './Home'

vi.mock('../room/push', () => ({
  usePushAvailable: vi.fn(() => true),
  askPermission: vi.fn(async () => true),
  saveReminder: vi.fn(async () => 'a'.repeat(32)),
  removeReminder: vi.fn(async () => {}),
  reminderDone: vi.fn(async () => {}),
}))

const ID = 'a'.repeat(32)

describe('Lembrete diário dos hábitos', () => {
  beforeEach(() => {
    vi.mocked(usePushAvailable).mockReturnValue(true)
    vi.mocked(askPermission).mockResolvedValue(true)
    vi.mocked(saveReminder).mockClear().mockResolvedValue(ID)
    vi.mocked(removeReminder).mockClear()
    vi.mocked(reminderDone).mockClear()
    // Os hábitos aparecem na página inicial de quem já usou.
    saveProfile({ name: 'Ana', color: 'tomato' })
  })

  it('liga o lembrete ao criar o hábito e mostra a hora no cartão', async () => {
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: /Novo hábito/ }))
    const dialog = screen.getByRole('dialog', { name: 'Novo hábito' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Leitura')
    await user.click(within(dialog).getByRole('switch', { name: 'Lembrete diário' }))
    expect(within(dialog).getByLabelText('Horário')).toHaveValue('20:00')
    await user.click(within(dialog).getByRole('button', { name: 'Criar hábito' }))

    await waitFor(() => expect(loadHabits()[0].reminder).toEqual({ id: ID, time: '20:00' }))
    expect(saveReminder).toHaveBeenCalledWith({ id: null, time: '20:00', name: 'Leitura', locale: 'pt-BR' })
    expect(await screen.findByText('lembrete às 20:00')).toBeInTheDocument()
  })

  it('com os avisos bloqueados, guarda o hábito e explica o que falta', async () => {
    vi.mocked(askPermission).mockResolvedValue(false)
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: /Novo hábito/ }))
    const dialog = screen.getByRole('dialog', { name: 'Novo hábito' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Leitura')
    await user.click(within(dialog).getByRole('switch', { name: 'Lembrete diário' }))
    await user.click(within(dialog).getByRole('button', { name: 'Criar hábito' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Os avisos estão bloqueados neste navegador')
    expect(loadHabits()[0].reminder).toBeNull()
    expect(saveReminder).not.toHaveBeenCalled()
  })

  it('desligar apaga o lembrete no servidor', async () => {
    const habit = addHabit({ name: 'Leitura', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    setHabitReminder(habit.id, { id: ID, time: '21:30' })
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: 'Editar Leitura' }))
    const dialog = screen.getByRole('dialog', { name: 'Editar hábito' })
    expect(within(dialog).getByLabelText('Horário')).toHaveValue('21:30')
    await user.click(within(dialog).getByRole('switch', { name: 'Lembrete diário' }))
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(removeReminder).toHaveBeenCalledWith(ID)
    expect(loadHabits()[0].reminder).toBeNull()
  })

  it('sem push no navegador ou no servidor, o lembrete nem aparece', async () => {
    vi.mocked(usePushAvailable).mockReturnValue(false)
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: /Novo hábito/ }))
    expect(screen.queryByRole('switch', { name: 'Lembrete diário' })).not.toBeInTheDocument()
  })

  it('cumprir a meta do dia avisa o servidor uma vez, para o lembrete de hoje não sair', () => {
    const habit = addHabit({ name: 'Inglês', perDay: 2 })
    if (!habit) throw new Error('hábito não criado')
    linkHabitRoom(habit.id, { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' })
    setHabitReminder(habit.id, { id: ID, time: '21:00' })
    const now = new Date(2026, 11, 18, 15, 0).getTime()
    recordHabitProgress('lontra-calma-k7m2xq', 'm1', 1, now)
    expect(reminderDone).not.toHaveBeenCalled()
    recordHabitProgress('lontra-calma-k7m2xq', 'm1', 2, now)
    expect(reminderDone).toHaveBeenCalledWith(ID, '2026-12-18')
    recordHabitProgress('lontra-calma-k7m2xq', 'm1', 3, now)
    expect(reminderDone).toHaveBeenCalledTimes(1)
  })

  it('apagar o hábito apaga o lembrete', () => {
    const habit = addHabit({ name: 'Leitura', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    setHabitReminder(habit.id, { id: ID, time: '21:00' })
    removeHabit(habit.id)
    expect(removeReminder).toHaveBeenCalledWith(ID)
  })
})
