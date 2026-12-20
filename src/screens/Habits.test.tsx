import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoom, getRoomPreview } from '../api/client'
import { addHabit, dayKey, linkHabitRoom, loadHabits, takeHabitStart } from '../room/habits'
import { hasJoined, saveProfile } from '../room/identity'
import { rememberRoom } from '../room/recent'
import { renderApp } from '../test/render'
import { Scenario } from '../test/scenario'
import { Home } from './Home'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  createRoom: vi.fn(),
  getRoomPreview: vi.fn(),
}))

const create = vi.mocked(createRoom)
const preview = vi.mocked(getRoomPreview)
const ROOM = { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' }

function habitWithRoom(days: Record<string, number> = {}) {
  const habit = addHabit({ name: 'Leitura', perDay: 1 })
  if (!habit) throw new Error('hábito não criado')
  linkHabitRoom(habit.id, ROOM)
  const [stored] = loadHabits()
  localStorage.setItem('pairmodoro:habits', JSON.stringify([{ ...stored, days }]))
  return habit
}

describe('Hábitos na página inicial', () => {
  beforeEach(() => {
    create.mockReset()
    preview.mockReset()
  })

  it('na primeira visita, nada de hábitos', () => {
    renderApp(<Home />)
    expect(screen.queryByRole('heading', { name: 'Seus hábitos' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Novo hábito/ })).not.toBeInTheDocument()
  })

  it('quem já usou e não tem hábito vê só o cartão de criar; criar um põe o cartão ao lado', async () => {
    saveProfile({ name: 'Ana', color: 'tomato' })
    const { user } = renderApp(<Home />)
    expect(screen.getByRole('heading', { name: 'Seus hábitos' })).toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Novo hábito/ }))

    const dialog = screen.getByRole('dialog', { name: 'Novo hábito' })
    await user.click(within(dialog).getByRole('button', { name: 'Criar hábito' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Dê um nome ao hábito.')
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome' }), 'Inglês')
    await user.click(within(dialog).getByRole('radio', { name: '2' }))
    await user.click(within(dialog).getByRole('button', { name: 'Criar hábito' }))

    expect(screen.getByRole('heading', { name: 'Seus hábitos' })).toBeInTheDocument()
    const card = screen.getByRole('article')
    expect(within(card).getByRole('heading', { name: 'Inglês' })).toBeInTheDocument()
    expect(card).toHaveTextContent('2 pomodoros por dia')
    expect(card).toHaveTextContent('Hoje: 0 de 2')
    expect(card).toHaveTextContent('Comece hoje')
    expect(within(card).getByRole('img')).toHaveAccessibleName('Últimas 2 semanas: 0 de 14 dias com a meta cumprida')
    // O botão é de contorno: o único tomate cheio da página é o de criar sala.
    expect(within(card).getByRole('button', { name: 'Criar sala de Inglês' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Novo hábito/ })).toHaveLength(1)
  })

  it('mostra o dia feito e a sequência', () => {
    const now = Date.now()
    const day = 24 * 60 * 60 * 1000
    habitWithRoom({ [dayKey(now)]: 1, [dayKey(now - day)]: 1, [dayKey(now - 2 * day)]: 1 })
    renderApp(<Home />)
    const card = screen.getByRole('article')
    expect(card).toHaveTextContent('Feito hoje')
    expect(card).toHaveTextContent('3 dias seguidos')
    expect(within(card).getByRole('img')).toHaveAccessibleName('Últimas 2 semanas: 3 de 14 dias com a meta cumprida')
  })

  it('edita e apaga, com confirmação', async () => {
    habitWithRoom()
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: 'Editar Leitura' }))
    const dialog = screen.getByRole('dialog', { name: 'Editar hábito' })
    const name = within(dialog).getByRole('textbox', { name: 'Nome' })
    await user.clear(name)
    await user.type(name, 'Leitura da noite')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(screen.getByRole('heading', { name: 'Leitura da noite' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Editar Leitura da noite' }))
    await user.click(screen.getByRole('button', { name: 'Apagar hábito' }))
    expect(screen.getByText('Apagar "Leitura da noite" e o histórico dele deste aparelho?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Apagar' }))
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Novo hábito/ })).toBeInTheDocument()
    expect(loadHabits()).toEqual([])
  })

  it('escolhe um emoji para o nome, troca e tira na edição', async () => {
    saveProfile({ name: 'Ana', color: 'tomato' })
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: /Novo hábito/ }))
    const dialog = screen.getByRole('dialog', { name: 'Novo hábito' })

    const emoji = within(dialog).getByRole('button', { name: 'Escolher emoji' })
    expect(emoji).toHaveAttribute('aria-expanded', 'false')
    await user.click(emoji)
    const grid = within(dialog).getByRole('group', { name: 'Emojis' })
    await user.click(within(grid).getByRole('button', { name: '📖' }))
    // Escolher fecha a grade e, sem nome ainda, leva para o nome.
    expect(within(dialog).queryByRole('group', { name: 'Emojis' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveFocus()
    await user.keyboard('Leitura')
    await user.click(within(dialog).getByRole('button', { name: 'Criar hábito' }))

    expect(screen.getByRole('heading', { name: '📖 Leitura' })).toBeInTheDocument()
    expect(loadHabits()[0].name).toBe('📖 Leitura')

    await user.click(screen.getByRole('button', { name: 'Editar 📖 Leitura' }))
    const edit = screen.getByRole('dialog', { name: 'Editar hábito' })
    expect(within(edit).getByRole('textbox', { name: 'Nome' })).toHaveValue('Leitura')
    await user.click(within(edit).getByRole('button', { name: 'Trocar emoji (📖)' }))
    expect(within(edit).getByRole('button', { name: '📖' })).toHaveAttribute('aria-pressed', 'true')
    // Esc fecha só a grade, não o diálogo.
    await user.keyboard('{Escape}')
    expect(within(edit).queryByRole('group', { name: 'Emojis' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Editar hábito' })).toBeInTheDocument()

    await user.click(within(edit).getByRole('button', { name: 'Trocar emoji (📖)' }))
    await user.click(within(edit).getByRole('button', { name: 'Sem emoji' }))
    expect(within(edit).getByRole('button', { name: 'Escolher emoji' })).toHaveFocus()
    await user.click(within(edit).getByRole('button', { name: 'Salvar' }))
    expect(loadHabits()[0].name).toBe('Leitura')
  })

  it('o botão volta para a sala fixa quando ela ainda existe', async () => {
    saveProfile({ name: 'Ana', color: 'tomato' })
    habitWithRoom()
    preview.mockResolvedValue(new Scenario().preview())
    const { user, history } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: 'Entrar na sala de Leitura' }))
    await waitFor(() => expect(history.at(-1)).toBe(`/r/${ROOM.slug}`))
    expect(create).not.toHaveBeenCalled()
    expect(hasJoined(ROOM.slug)).toBe(true)
    expect(takeHabitStart(ROOM.slug)).toBe(true)
  })

  it('o botão cria outra sala, com o hábito como meta, quando a fixa expirou', async () => {
    habitWithRoom()
    preview.mockResolvedValue(null)
    create.mockResolvedValue({ slug: 'coruja-sabia-p3n8vw', name: 'Coruja Sábia' })
    const { user, history } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: 'Entrar na sala de Leitura' }))
    await waitFor(() => expect(history.at(-1)).toBe('/r/coruja-sabia-p3n8vw'))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ rhythm: 'short', goal: 'Leitura', source: 'habit' }))
    expect(loadHabits()[0].room).toEqual({ slug: 'coruja-sabia-p3n8vw', name: 'Coruja Sábia' })
    // Sem apelido guardado, a pessoa passa pela antessala para dizer um.
    expect(hasJoined('coruja-sabia-p3n8vw')).toBe(false)
  })

  it('avisa quando não dá para abrir a sala', async () => {
    habitWithRoom()
    preview.mockRejectedValue(new Error('rede'))
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: 'Entrar na sala de Leitura' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para abrir a sala. Tente de novo.')
  })

  it('a sala do hábito não se repete em "Voltar pra uma sala"', () => {
    habitWithRoom()
    rememberRoom(ROOM)
    renderApp(<Home />)
    expect(screen.queryByRole('heading', { name: 'Voltar pra uma sala' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tem um link ou código?' })).toBeInTheDocument()
  })
})
