import { screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoom } from '../api/client'
import { hasJoined, saveProfile } from '../room/identity'
import { renderApp } from '../test/render'
import { NewRoom } from './NewRoom'

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  createRoom: vi.fn(),
}))

const create = vi.mocked(createRoom)
const ROOM = { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' }

describe('/new', () => {
  beforeEach(() => create.mockReset())

  it('cria uma sala longa, uma só, e entra direto quem já tem apelido', async () => {
    saveProfile({ name: 'Ana', color: 'tomato' })
    create.mockResolvedValue(ROOM)
    const { history } = renderApp(
      <StrictMode>
        <NewRoom />
      </StrictMode>,
      { path: '/new' },
    )
    expect(screen.getByRole('status')).toHaveTextContent('Criando sua sala…')
    await waitFor(() => expect(history.at(-1)).toBe(`/r/${ROOM.slug}`))
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ rhythm: 'long', locale: 'pt-BR', source: 'new' }))
    expect(hasJoined(ROOM.slug)).toBe(true)
  })

  it('sem apelido, a sala abre pela antessala', async () => {
    create.mockResolvedValue(ROOM)
    const { history } = renderApp(<NewRoom />, { path: '/new' })
    await waitFor(() => expect(history.at(-1)).toBe(`/r/${ROOM.slug}`))
    expect(hasJoined(ROOM.slug)).toBe(false)
  })

  it('se falhar, deixa tentar de novo', async () => {
    create.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(ROOM)
    const { user, history } = renderApp(<NewRoom />, { path: '/new' })
    expect(await screen.findByRole('heading', { name: 'Não deu para criar a sala' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(history.at(-1)).toBe(`/r/${ROOM.slug}`))
    expect(create).toHaveBeenCalledTimes(2)
  })
})
