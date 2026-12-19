import { describe, expect, it } from 'vitest'
import { forgetRoom, loadRecent, MAX_RECENT, rememberRoom } from './recent'

describe('salas recentes', () => {
  it('põe a última sala no topo, sem repetir', () => {
    rememberRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' }, 1)
    rememberRoom({ slug: 'coruja-sabia-p3n8vw', name: 'Coruja Sábia' }, 2)
    rememberRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' }, 3)
    expect(loadRecent()).toEqual([
      { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', at: 3 },
      { slug: 'coruja-sabia-p3n8vw', name: 'Coruja Sábia', at: 2 },
    ])
  })

  it(`guarda só as ${MAX_RECENT} últimas`, () => {
    for (const [index, slug] of ['anta-bbbbbb', 'boto-cccccc', 'cutia-dddddd', 'gato-ffffff'].entries()) {
      rememberRoom({ slug, name: slug }, index)
    }
    expect(loadRecent().map((room) => room.slug)).toEqual(['gato-ffffff', 'cutia-dddddd', 'boto-cccccc'])
  })

  it('esquece a sala de quem saiu', () => {
    rememberRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' }, 1)
    forgetRoom('lontra-calma-k7m2xq')
    expect(loadRecent()).toEqual([])
    expect(localStorage.getItem('pairmodoro:recent')).toBeNull()
  })

  it('ignora o que não parece uma sala', () => {
    localStorage.setItem(
      'pairmodoro:recent',
      JSON.stringify([{ slug: '../api', name: 'x', at: 1 }, 'lixo', { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', at: 1 }]),
    )
    expect(loadRecent()).toEqual([{ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', at: 1 }])
    localStorage.setItem('pairmodoro:recent', '{quebrado')
    expect(loadRecent()).toEqual([])
  })
})
