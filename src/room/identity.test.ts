import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserKey, hasJoined, markJoined, saveProfile } from './identity'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

describe('identidade com o armazenamento bloqueado', () => {
  it('ainda dá uma chave, mesmo sem localStorage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const key = browserKey()
    expect(key).toMatch(/^[0-9a-f]{32}$/)
    // A mesma aba recebe sempre a mesma chave, para a sala reconhecer a pessoa.
    expect(browserKey()).toBe(key)
  })

  it('não quebra ao guardar o perfil nem ao marcar a antessala', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(() => saveProfile({ name: 'Ana', color: 'tomato' })).not.toThrow()
    expect(() => markJoined('lontra-calma-k7m2xq', true)).not.toThrow()
    expect(hasJoined('lontra-calma-k7m2xq')).toBe(false)
  })
})
