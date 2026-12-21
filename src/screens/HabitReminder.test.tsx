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

    const everyDay = [0, 1, 2, 3, 4, 5, 6]
    await waitFor(() => expect(loadHabits()[0].reminder).toEqual({ id: ID, time: '20:00', days: everyDay }))
    // O código do hábito vai junto: o clique no aviso abre a sala dele.
    expect(saveReminder).toHaveBeenCalledWith({
      id: null,
      habitId: loadHabits()[0].id,
      time: '20:00',
      days: everyDay,
      name: 'Leitura',
      locale: 'pt-BR',
    })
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
    setHabitReminder(habit.id, { id: ID, time: '21:30', days: [0, 1, 2, 3, 4, 5, 6] })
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

  it('escolhe os dias da semana do lembrete e mostra o resumo no cartão', async () => {
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: /Novo hábito/ }))
    const dialog = screen.getByRole('dialog', { name: 'Novo hábito' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Leitura')
    await user.click(within(dialog).getByRole('switch', { name: 'Lembrete diário' }))
    const days = within(dialog).getByRole('group', { name: 'Dias do lembrete' })
    // Domingo primeiro, como no calendário daqui; todos ligados ao começar.
    expect(within(days).getAllByRole('button').map((button) => button.textContent)).toEqual(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'])
    expect(within(days).getAllByRole('button', { pressed: true })).toHaveLength(7)
    await user.click(within(days).getByRole('button', { name: 'domingo' }))
    await user.click(within(days).getByRole('button', { name: 'sábado' }))
    expect(within(days).getByRole('button', { name: 'sábado' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(within(dialog).getByRole('button', { name: 'Criar hábito' }))

    await waitFor(() => expect(loadHabits()[0].reminder).toEqual({ id: ID, time: '20:00', days: [1, 2, 3, 4, 5] }))
    expect(saveReminder).toHaveBeenCalledWith(expect.objectContaining({ days: [1, 2, 3, 4, 5] }))
    expect(await screen.findByText('lembrete às 20:00 · dias úteis')).toBeInTheDocument()
  })

  it('o último dia marcado não desliga: lembrete sem nenhum dia é lembrete desligado', async () => {
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: /Novo hábito/ }))
    const dialog = screen.getByRole('dialog', { name: 'Novo hábito' })
    await user.click(within(dialog).getByRole('switch', { name: 'Lembrete diário' }))
    const days = within(dialog).getByRole('group', { name: 'Dias do lembrete' })
    for (const name of ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']) {
      await user.click(within(days).getByRole('button', { name }))
    }
    expect(within(days).getAllByRole('button', { pressed: true }).map((button) => button.textContent)).toEqual(['sáb'])
  })

  it('o cartão lista os dias quando não são todos, e o diálogo volta com eles marcados', async () => {
    const habit = addHabit({ name: 'Inglês', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    setHabitReminder(habit.id, { id: ID, time: '07:30', days: [1, 3, 5] })
    const { user } = renderApp(<Home />)
    expect(screen.getByText('lembrete às 07:30 · seg, qua, sex')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Editar Inglês' }))
    const days = within(screen.getByRole('dialog', { name: 'Editar hábito' })).getByRole('group', { name: 'Dias do lembrete' })
    expect(within(days).getAllByRole('button', { pressed: true }).map((button) => button.textContent)).toEqual(['seg', 'qua', 'sex'])
  })

  it('no espanhol, a semana começa na segunda', async () => {
    const habit = addHabit({ name: 'Lectura', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    setHabitReminder(habit.id, { id: ID, time: '07:30', days: [0, 6] })
    const { user } = renderApp(<Home />, { locale: 'es' })
    expect(screen.getByText('recordatorio a las 07:30 · fines de semana')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Editar Lectura' }))
    const days = screen.getByRole('group', { name: 'Días del recordatorio' })
    expect(within(days).getAllByRole('button')[0]).toHaveTextContent('lun')
  })

  it('lembrete de antes da escolha dos dias passa a abrir a sala do hábito, sem mudar o horário', async () => {
    const habit = addHabit({ name: 'Leitura', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    setHabitReminder(habit.id, { id: ID, time: '21:00' })
    renderApp(<Home />)
    await waitFor(() => expect(loadHabits()[0].reminder).toEqual({ id: ID, time: '21:00', days: [0, 1, 2, 3, 4, 5, 6] }))
    expect(saveReminder).toHaveBeenCalledTimes(1)
    expect(saveReminder).toHaveBeenCalledWith({
      id: ID,
      habitId: habit.id,
      time: '21:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      name: 'Leitura',
      locale: 'pt-BR',
    })
    expect(screen.getByText('lembrete às 21:00')).toBeInTheDocument()
  })

  it('sem os avisos liberados, o lembrete antigo fica como está e tenta de novo depois', async () => {
    vi.mocked(saveReminder).mockResolvedValue(null)
    const habit = addHabit({ name: 'Leitura', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    setHabitReminder(habit.id, { id: ID, time: '21:00' })
    renderApp(<Home />)
    await waitFor(() => expect(saveReminder).toHaveBeenCalledTimes(1))
    expect(loadHabits()[0].reminder).toEqual({ id: ID, time: '21:00' })
  })

  it('apagar o hábito apaga o lembrete', () => {
    const habit = addHabit({ name: 'Leitura', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    setHabitReminder(habit.id, { id: ID, time: '21:00' })
    removeHabit(habit.id)
    expect(removeReminder).toHaveBeenCalledWith(ID)
  })
})
