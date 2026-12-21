import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRoom } from './client'

const post = vi.hoisted(() => vi.fn())
vi.mock('openapi-fetch', () => ({ default: () => ({ POST: post, GET: vi.fn() }) }))

const input = { rhythm: 'long', locale: 'pt-BR', ownerKey: 'a1b2c3d4e5f60718293a4b5c6d7e8f90' } as const

describe('criar sala', () => {
  afterEach(() => post.mockReset())

  it('leva a origem da visita, quando há uma', async () => {
    sessionStorage.setItem('pairmodoro:origin', 'producthunt')
    post.mockResolvedValue({ data: { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' } })
    await createRoom(input)
    expect(post).toHaveBeenCalledWith('/api/rooms', { body: { ...input, origin: 'producthunt' } })
  })

  it('sem origem, o pedido fica como antes', async () => {
    post.mockResolvedValue({ data: { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' } })
    await createRoom(input)
    expect(post).toHaveBeenCalledWith('/api/rooms', { body: input })
  })
})
