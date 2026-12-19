import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOM_TTL_MS } from '@shared/protocol'
import { getRoomPreview } from '../api/client'
import { hasJoined, saveProfile } from '../room/identity'
import { loadRecent, rememberRoom } from '../room/recent'
import { renderApp } from '../test/render'
import { Scenario } from '../test/scenario'
import { Home } from './Home'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  getRoomPreview: vi.fn(),
}))

const preview = vi.mocked(getRoomPreview)
const SLUG = 'lontra-calma-k7m2xq'

describe('Voltar para a sala', () => {
  beforeEach(() => {
    preview.mockReset()
  })

  it('não aparece para quem nunca entrou numa sala', () => {
    renderApp(<Home />)
    expect(screen.queryByRole('heading', { name: 'Voltar para a sala' })).not.toBeInTheDocument()
    expect(preview).not.toHaveBeenCalled()
  })

  it('mostra a sala com a fase e quem está nela, e entra direto', async () => {
    saveProfile({ name: 'Bruno', color: 'blue' })
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockResolvedValue(new Scenario().focus().preview())
    const { user, history } = renderApp(<Home />)
    expect(screen.getByRole('heading', { name: 'Voltar para a sala' })).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /Lontra Calma/ })
    await waitFor(() => expect(link).toHaveTextContent('Em foco · 4 pessoas'))
    await user.click(link)
    expect(history.at(-1)).toBe(`/r/${SLUG}`)
    expect(hasJoined(SLUG)).toBe(true)
  })

  it('não conta quem fechou a aba e ainda guarda o lugar', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockResolvedValue(new Scenario().focus().drop('Diego').preview())
    renderApp(<Home />)
    const link = screen.getByRole('link', { name: /Lontra Calma/ })
    await waitFor(() => expect(link).toHaveTextContent('Em foco · 3 pessoas'))
  })

  it('some e esquece a sala que já expirou', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockResolvedValue(null)
    renderApp(<Home />)
    await waitFor(() => expect(screen.queryByRole('link', { name: /Lontra Calma/ })).not.toBeInTheDocument())
    expect(loadRecent()).toEqual([])
  })

  it('sala visitada fora do prazo só aparece se ainda existir', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' }, Date.now() - ROOM_TTL_MS - 1)
    let answer: (value: ReturnType<Scenario['preview']>) => void = () => {}
    preview.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    renderApp(<Home />)
    expect(screen.queryByRole('link', { name: /Lontra Calma/ })).not.toBeInTheDocument()
    answer(new Scenario({ people: 2 }).preview())
    expect(await screen.findByRole('link', { name: /Lontra Calma/ })).toHaveTextContent('Antes de começar · 2 pessoas')
  })

  it('numa falha de rede, mantém a sala recente sem a situação', async () => {
    rememberRoom({ slug: SLUG, name: 'Lontra Calma' })
    preview.mockRejectedValue(new Error('offline'))
    renderApp(<Home />)
    await waitFor(() => expect(preview).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: /Lontra Calma/ })).toBeInTheDocument()
    expect(loadRecent()).toHaveLength(1)
  })
})
