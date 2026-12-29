import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOSE_KICKED, CLOSE_LEFT, CLOSE_REJECTED, PING, PONG, ROOM_TTL_MS, type ServerMessage } from '@shared/protocol'
import { stepBots } from './bots'
import { MockRoomHost, parseRhythm, type MockClient } from './host'

/** Uma aba conectada ao servidor simulado. */
class Tab implements MockClient {
  static count = 0
  id = `tab-${(Tab.count += 1)}`
  raw: string[] = []
  closed: number | null = null

  send(data: string) {
    this.raw.push(data)
  }

  close(code = 1000) {
    this.closed = code
  }

  get messages(): ServerMessage[] {
    return this.raw.filter((data) => data !== PONG).map((data) => JSON.parse(data) as ServerMessage)
  }

  /** O estado mais recente que esta aba recebeu. */
  get last() {
    const states = this.messages.filter((message) => message.type === 'state')
    const last = states.at(-1)
    if (!last) throw new Error('nenhum estado recebido')
    return last
  }
}

function setup() {
  const host = new MockRoomHost()
  const created = host.create({ rhythm: 'demo', locale: 'pt-BR', ownerKey: 'key-ana-0000000000' })
  if (!created) throw new Error('sala não criada')
  const enter = (name: string, key = `key-${name.toLowerCase()}-0000000000`) => {
    const tab = new Tab()
    host.connect(tab, created.slug)
    host.receive(tab.id, JSON.stringify({ type: 'hello', key, name, color: 'tomato' }))
    return tab
  }
  const say = (tab: Tab, event: object) => host.receive(tab.id, JSON.stringify(event))
  return { host, slug: created.slug, enter, say }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.UTC(2026, 11, 18, 14))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('servidor simulado', () => {
  it('cria salas com nome legível e mostra a prévia', () => {
    const { host, slug } = setup()
    expect(slug).toMatch(/^[a-z]+-[a-z]+-[a-z0-9]{6}$/)
    expect(host.preview(slug)).toMatchObject({ slug, phase: 'lobby', members: [], full: false, capacity: 8 })
    expect(host.preview('nao-existe')).toBeNull()
    expect(host.preview('../etc')).toBeNull()
  })

  it('cria a sala com o nome escolhido, e o endereço sai dele', () => {
    const host = new MockRoomHost()
    const created = host.create({ rhythm: 'long', locale: 'pt-BR', ownerKey: 'key-ana-0000000000', name: '  Time de   design ' })
    expect(created?.name).toBe('Time de design')
    expect(created?.slug).toMatch(/^time-de-design-[a-z0-9]{6}$/)
    expect(host.preview(created!.slug)).toMatchObject({ name: 'Time de design', phase: 'lobby' })
    // Nome só de espaços é o mesmo que nenhum: a sala ganha um sorteado.
    const drawn = host.create({ rhythm: 'long', locale: 'pt-BR', ownerKey: 'key-ana-0000000000', name: '   ' })
    expect(drawn?.name).toMatch(/^[A-ZÀ-Ú][a-zà-ú]+ [A-ZÀ-Ú][a-zà-ú]+$/)
  })

  it('a admin troca o nome da sala e todo mundo recebe o nome novo', () => {
    const { host, slug, enter } = setup()
    const ana = enter('Ana')
    const bruno = enter('Bruno')
    host.receive(bruno.id, JSON.stringify({ type: 'set_name', name: 'Sala do Bruno' }))
    expect(bruno.messages.at(-1)).toEqual({ type: 'error', code: 'not_allowed' })
    host.receive(ana.id, JSON.stringify({ type: 'set_name', name: 'Time de design' }))
    expect(bruno.last.state.name).toBe('Time de design')
    expect(host.preview(slug)).toMatchObject({ slug, name: 'Time de design' })
  })

  it('quem criou a sala entra como admin e todos recebem o estado', () => {
    const { enter } = setup()
    const ana = enter('Ana')
    const bruno = enter('Bruno')
    expect(ana.last.state.adminId).toBe(ana.last.you)
    expect(ana.last.state.members.map((member) => member.name)).toEqual(['Ana', 'Bruno'])
    expect(bruno.last.you).not.toBe(ana.last.you)
  })

  it('responde ao ping sem mexer na sala', () => {
    const { host, enter } = setup()
    const ana = enter('Ana')
    const before = ana.messages.length
    host.receive(ana.id, PING)
    expect(ana.raw.at(-1)).toBe(PONG)
    expect(ana.messages).toHaveLength(before)
  })

  it('responde ao acerto de relógio com a hora, mesmo antes do hello, sem mexer na sala', () => {
    const { host, slug, enter } = setup()
    const ana = enter('Ana')
    const states = ana.messages.filter((message) => message.type === 'state').length
    const visitor = new Tab()
    host.connect(visitor, slug)
    host.receive(visitor.id, JSON.stringify({ type: 'sync', t: 42.5 }))
    expect(visitor.messages).toEqual([{ type: 'time', t: 42.5, now: Date.now() }])
    expect(ana.messages.filter((message) => message.type === 'state')).toHaveLength(states)
  })

  it('aceita o relato do relógio sem responder nada', () => {
    const { enter, say } = setup()
    const ana = enter('Ana')
    const before = ana.raw.length
    say(ana, { type: 'clock', rtt: 120, lag: 60 })
    expect(ana.raw).toHaveLength(before)
  })

  it('recusa o que as regras recusam, só para quem tentou', () => {
    const { enter, say } = setup()
    const ana = enter('Ana')
    const bruno = enter('Bruno')
    const seen = ana.messages.length
    say(bruno, { type: 'start' })
    expect(bruno.messages.at(-1)).toEqual({ type: 'error', code: 'not_allowed' })
    expect(ana.messages).toHaveLength(seen)
  })

  it('não aceita evento antes do hello nem mensagem quebrada', () => {
    const { host, slug } = setup()
    const tab = new Tab()
    host.connect(tab, slug)
    host.receive(tab.id, JSON.stringify({ type: 'start' }))
    expect(tab.messages.at(-1)).toEqual({ type: 'error', code: 'not_joined' })
    host.receive(tab.id, '{isso não é json')
    expect(tab.messages.at(-1)).toEqual({ type: 'error', code: 'invalid' })
  })

  it('vira as fases sozinho, como o alarme do servidor de verdade', () => {
    const { enter, say } = setup()
    const ana = enter('Ana')
    say(ana, { type: 'start' })
    expect(ana.last.state.phase).toBe('focus')
    vi.advanceTimersByTime(40_000)
    expect(ana.last.state.phase).toBe('break')
    vi.advanceTimersByTime(45_000)
    expect(ana.last.state).toMatchObject({ phase: 'focus', cycle: 2 })
    vi.advanceTimersByTime(40_000)
    expect(ana.last.state).toMatchObject({ phase: 'break', cycle: 2 })
    vi.advanceTimersByTime(60_000)
    expect(ana.last.state.phase).toBe('ended')
  })

  it('manda a reação para todos, sem guardar no estado', () => {
    const { enter, say } = setup()
    const ana = enter('Ana')
    const bruno = enter('Bruno')
    say(ana, { type: 'start' })
    say(bruno, { type: 'react', emoji: 'coffee' })
    const reaction = { type: 'reaction', memberId: bruno.last.you, emoji: 'coffee' }
    expect(ana.messages).toContainEqual(reaction)
    expect(bruno.messages).toContainEqual(reaction)
  })

  it('rejeita quem chega com a sala cheia', () => {
    const { enter } = setup()
    for (const name of ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabi', 'Hugo']) enter(name)
    const late = enter('Ivo')
    expect(late.messages.at(-1)).toEqual({ type: 'rejected', reason: 'full' })
    expect(late.closed).toBe(CLOSE_REJECTED)
  })

  it('avisa quem foi removido e fecha a conexão', () => {
    const { enter, say } = setup()
    const ana = enter('Ana')
    const bruno = enter('Bruno')
    say(ana, { type: 'kick', memberId: bruno.last.you })
    expect(bruno.messages.at(-1)).toEqual({ type: 'rejected', reason: 'kicked' })
    expect(bruno.closed).toBe(CLOSE_KICKED)
    expect(ana.last.state.members).toHaveLength(1)
  })

  it('quem sai por vontade própria some da sala na hora', () => {
    const { enter, say } = setup()
    const ana = enter('Ana')
    const bruno = enter('Bruno')
    say(bruno, { type: 'leave' })
    expect(bruno.closed).toBe(CLOSE_LEFT)
    expect(ana.last.state.members.map((member) => member.name)).toEqual(['Ana'])
  })

  it('quem perde a conexão fica na sala por 2 minutos e pode voltar', () => {
    const { host, enter } = setup()
    const ana = enter('Ana')
    const bruno = enter('Bruno')
    host.close(bruno.id)
    expect(ana.last.state.members[1]).toMatchObject({ name: 'Bruno', connected: false })

    vi.advanceTimersByTime(60_000)
    const back = enter('Bruno')
    expect(back.last.state.members[1]).toMatchObject({ name: 'Bruno', connected: true })
    expect(back.last.you).toBe(bruno.last.you)

    host.close(back.id)
    vi.advanceTimersByTime(2 * 60_000)
    expect(ana.last.state.members.map((member) => member.name)).toEqual(['Ana'])
  })

  it('duas abas da mesma pessoa contam como uma só', () => {
    const { host, enter } = setup()
    const first = enter('Ana')
    const second = enter('Ana')
    expect(second.last.state.members).toHaveLength(1)
    host.close(first.id)
    expect(second.last.state.members[0].connected).toBe(true)
  })

  it('a sala some depois de 7 dias sem uso, e não antes', () => {
    const { host, slug } = setup()
    vi.advanceTimersByTime(ROOM_TTL_MS - 60_000)
    expect(host.preview(slug)).not.toBeNull()
    vi.advanceTimersByTime(60_000 + 1)
    expect(host.preview(slug)).toBeNull()
  })

  it('só aceita ritmos que existem, e lê os nomes antigos como sessão longa', () => {
    expect(parseRhythm('short')).toBe('short')
    expect(parseRhythm('long')).toBe('long')
    expect(parseRhythm('demo')).toBe('demo')
    expect(parseRhythm('25-5')).toBe('long')
    expect(parseRhythm('50-10')).toBe('long')
    expect(parseRhythm('90-1')).toBeNull()
    expect(parseRhythm('toString')).toBeNull()
    expect(parseRhythm(undefined)).toBeNull()
  })
})

describe('colegas simulados', () => {
  it('entram aos poucos, escrevem a tarefa e pedem pausa no primeiro foco', () => {
    const { host, slug, enter, say } = setup()
    const ana = enter('Ana')
    const memory = { joined: new Set<string>(), askedPause: false }
    const step = (ms: number) => {
      vi.advanceTimersByTime(ms)
      host.mutate(slug, (record, now) => stepBots(record, now, memory))
    }

    step(1000)
    expect(ana.last.state.members).toHaveLength(1)
    step(11_000)
    expect(ana.last.state.members.map((member) => member.name)).toEqual(['Ana', 'Bruno', 'Carla', 'Diego'])
    step(2000)
    expect(ana.last.state.members.slice(1).every((member) => member.task)).toBe(true)

    say(ana, { type: 'start' })
    step(16_000)
    expect(ana.last.state.requests).toMatchObject([{ kind: 'pause' }])
  })

  it('vão embora quando não sobra ninguém de verdade', () => {
    const { host, slug, enter } = setup()
    const ana = enter('Ana')
    const memory = { joined: new Set<string>(), askedPause: false }
    vi.advanceTimersByTime(12_000)
    host.mutate(slug, (record, now) => stepBots(record, now, memory))
    expect(host.preview(slug)?.members).toHaveLength(4)

    host.close(ana.id)
    host.mutate(slug, (record, now) => stepBots(record, now, memory))
    expect(host.preview(slug)?.members.map((member) => member.name)).toEqual(['Ana'])
  })
})
