import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RHYTHMS, type RoomState } from '@shared/protocol'
import { RoomConnection } from '../room/connection'
import { createDemo, memoryStorage } from './session'

const DEMO = RHYTHMS.demo
const WHOLE_SESSION = DEMO.focusMs * 2 + DEMO.breakMs + DEMO.finalBreakMs

function enter(slug: string, openSocket: ReturnType<typeof createDemo>['openSocket']) {
  const connection = new RoomConnection({ slug, key: 'chave-de-quem-visita', name: 'Mari', color: 'pink', openSocket })
  connection.connect()
  return connection
}

const state = (connection: RoomConnection) => connection.getSnapshot().state as RoomState

describe('sala de demonstração', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('quem visita encontra os três colegas com tarefa e cai direto no primeiro foco, como admin', async () => {
    const demo = createDemo({ locale: 'pt-BR', ownerKey: 'chave-de-quem-visita', goal: 'Lançar o novo checkout' })
    const connection = enter(demo.slug, demo.openSocket)
    await vi.advanceTimersByTimeAsync(0)

    const room = state(connection)
    const you = connection.getSnapshot().you
    expect(room.rhythm).toBe('demo')
    expect(room.phase).toBe('focus')
    expect(room.cycle).toBe(1)
    expect(room.goal).toBe('Lançar o novo checkout')
    expect(room.adminId).toBe(you)
    expect(room.members.map((member) => member.name)).toEqual(['Bruno', 'Carla', 'Diego', 'Mari'])
    expect(room.members.filter((member) => member.name !== 'Mari').every((member) => member.task !== '')).toBe(true)
    connection.dispose()
  })

  it('os colegas esperam quem visita: sem ninguém, não saem da sala', async () => {
    const demo = createDemo({ locale: 'en', ownerKey: 'chave-de-quem-visita', goal: 'Ship it' })
    const stop = demo.start()
    await vi.advanceTimersByTimeAsync(5000)
    const connection = enter(demo.slug, demo.openSocket)
    await vi.advanceTimersByTimeAsync(0)
    expect(state(connection).members).toHaveLength(4)
    expect(state(connection).phase).toBe('focus')
    stop()
    connection.dispose()
  })

  it('a sessão inteira dura uns 3 minutos e termina com 8 tomates, sem pedido de pausa', async () => {
    const demo = createDemo({ locale: 'pt-BR', ownerKey: 'chave-de-quem-visita', goal: 'Lançar o novo checkout' })
    const stop = demo.start()
    const connection = enter(demo.slug, demo.openSocket)
    await vi.advanceTimersByTimeAsync(0)

    await vi.advanceTimersByTimeAsync(DEMO.focusMs + 15_000)
    const pause = state(connection)
    expect(pause.phase).toBe('break')
    expect(pause.harvest).toBe(4)
    // Na pausa os colegas contam como foi e escrevem no chat.
    expect(pause.chat.length).toBeGreaterThan(0)
    expect(pause.requests).toEqual([])

    await vi.advanceTimersByTimeAsync(WHOLE_SESSION - DEMO.focusMs - 15_000 + 1000)
    const end = state(connection)
    expect(end.phase).toBe('ended')
    expect(end.harvest).toBe(8)
    expect(WHOLE_SESSION).toBeLessThanOrEqual(190_000)
    stop()
    connection.dispose()
  })

  it('sair da sala chega à sala antes de a conexão fechar', async () => {
    const demo = createDemo({ locale: 'es', ownerKey: 'chave-de-quem-visita', goal: 'Lanzar' })
    const connection = enter(demo.slug, demo.openSocket)
    await vi.advanceTimersByTimeAsync(0)
    connection.leave()
    await vi.advanceTimersByTimeAsync(0)
    expect(connection.getSnapshot().closedReason).toBe('left')
    // Quem saiu não fica na lista: uma conexão nova vê só os três colegas.
    const other = new RoomConnection({ slug: demo.slug, key: 'outra-chave-qualquer', name: 'Ana', color: 'purple', openSocket: demo.openSocket })
    other.connect()
    await vi.advanceTimersByTimeAsync(0)
    expect(state(other).members.map((member) => member.name)).toEqual(['Bruno', 'Carla', 'Diego', 'Ana'])
    other.dispose()
  })
})

describe('armazenamento na memória', () => {
  it('guarda, lista e apaga como o localStorage, sem tocar nele', () => {
    const storage = memoryStorage()
    storage.setItem('a', '1')
    storage.setItem('b', '2')
    expect(storage.length).toBe(2)
    expect(storage.getItem('a')).toBe('1')
    expect(storage.key(1)).toBe('b')
    storage.removeItem('a')
    expect(storage.getItem('a')).toBeNull()
    storage.clear()
    expect(storage.length).toBe(0)
    expect(localStorage.length).toBe(0)
  })
})
