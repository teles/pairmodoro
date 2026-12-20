import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOM_TTL_MS } from '@shared/protocol'
import { createRoom, getRoomPreview } from '../api/client'
import { hasJoined, saveProfile } from '../room/identity'
import { loadRecent, rememberRoom } from '../room/recent'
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
const SLUG = 'lontra-calma-k7m2xq'

function card() {
  return screen.getByRole('region', { name: 'Voltar pra uma sala' })
}

describe('Voltar pra uma sala', () => {
  beforeEach(() => {
    preview.mockReset()
    create.mockReset()
  })

  it('não aparece para quem nunca entrou numa sala', () => {
    renderApp(<Home />)
    expect(screen.queryByRole('heading', { name: 'Voltar pra uma sala' })).not.toBeInTheDocument()
    expect(preview).not.toHaveBeenCalled()
  })

  it('a sala com gente agora vem em destaque, com o ciclo, e entra direto', async () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockResolvedValue(new Scenario().focus().preview())
    const { user, history } = renderApp(<Home />)
    await waitFor(() => expect(card()).toHaveTextContent('4 pessoas focando · ciclo 1 de 4'))
    await user.click(within(card()).getByRole('button', { name: 'Entrar em Lontra Calma' }))
    expect(history.at(-1)).toBe(`/r/${SLUG}`)
    expect(hasJoined(SLUG)).toBe(true)
  })

  it('não conta quem fechou a aba e ainda guarda o lugar', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockResolvedValue(new Scenario().focus().drop('Diego').preview())
    renderApp(<Home />)
    await waitFor(() => expect(card()).toHaveTextContent('3 pessoas focando · ciclo 1 de 4'))
  })

  it('sala encerrada fica discreta, e "Recriar" abre outra no mesmo ritmo', async () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockResolvedValue(new Scenario({ rhythm: 'short' }).ended().preview())
    create.mockResolvedValue({ slug: 'coruja-sabia-p3n8vw', name: 'Coruja Sábia' })
    const { user, history } = renderApp(<Home />)
    await waitFor(() => expect(card()).toHaveTextContent('Encerrada hoje'))
    await user.click(within(card()).getByRole('button', { name: 'Recriar Lontra Calma' }))
    await waitFor(() => expect(history.at(-1)).toBe('/r/coruja-sabia-p3n8vw'))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ rhythm: 'short' }))
    expect(hasJoined('coruja-sabia-p3n8vw')).toBe(true)
  })

  it('some e esquece a sala que já expirou', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockResolvedValue(null)
    renderApp(<Home />)
    await waitFor(() => expect(screen.queryByText('Lontra Calma')).not.toBeInTheDocument())
    expect(loadRecent()).toEqual([])
  })

  it('sala visitada fora do prazo só aparece se ainda existir', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' }, Date.now() - ROOM_TTL_MS - 1)
    let answer: (value: ReturnType<Scenario['preview']>) => void = () => {}
    preview.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    renderApp(<Home />)
    expect(screen.queryByText('Lontra Calma')).not.toBeInTheDocument()
    answer(new Scenario({ people: 2 }).preview())
    expect(await screen.findByText('Lontra Calma')).toBeInTheDocument()
    expect(card()).toHaveTextContent('2 pessoas · antes de começar')
  })

  it('numa falha de rede, mantém a sala recente sem a situação', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockRejectedValue(new Error('offline'))
    renderApp(<Home />)
    await waitFor(() => expect(preview).toHaveBeenCalled())
    expect(within(card()).getByRole('button', { name: 'Entrar em Lontra Calma' })).toBeInTheDocument()
    expect(loadRecent()).toHaveLength(1)
  })

  it('o campo aceita o código ou o link da sala', async () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    const { user, history } = renderApp(<Home />)
    const field = screen.getByRole('textbox', { name: 'Link ou código da sala' })
    await user.type(field, 'qualquer coisa')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Esse link não parece ser de uma sala.')
    await user.clear(field)
    await user.type(field, SLUG)
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(history.at(-1)).toBe(`/r/${SLUG}`)
  })
})
