import { describe, expect, it } from 'vitest'
import {
  DISCONNECT_GRACE_MS,
  EXTEND_MS,
  MAX_MEMBERS,
  MAX_ROOM_NAME_LENGTH,
  RHYTHMS,
  ROOM_TTL_MS,
  sessionMs,
  type AvatarColor,
} from './protocol.ts'
import {
  apply,
  canControl,
  cleanText,
  controllerId,
  createRoom,
  disconnect,
  MAX_SEATS,
  isExpired,
  join,
  nextDeadline,
  phaseAfter,
  remainingMs,
  tick,
  type RoomRecord,
} from './room.ts'

const T0 = 1_700_000_000_000
const FOCUS = RHYTHMS.long.focusMs
const BREAK = RHYTHMS.long.breakMs
const FINAL_BREAK = RHYTHMS.long.finalBreakMs

function newRoom(): RoomRecord {
  return createRoom({
    slug: 'lontra-calma-k7m2xq',
    name: 'Lontra Calma',
    rhythm: 'long',
    ownerKey: 'key-ana',
    now: T0,
  })
}

function enter(record: RoomRecord, who: string, now = T0, color: AvatarColor = 'tomato') {
  const result = join(record, { key: `key-${who.toLowerCase()}`, name: who, color }, now)
  if (!result.memberId) throw new Error(`entrada recusada: ${result.rejected}`)
  return { record: result.record, id: result.memberId }
}

/** Sala com Ana (admin), Bruno, Carla e Diego. */
function fourPeople() {
  let record = newRoom()
  const ids: Record<string, string> = {}
  for (const who of ['Ana', 'Bruno', 'Carla', 'Diego']) {
    const entered = enter(record, who, T0 + Object.keys(ids).length)
    record = entered.record
    ids[who] = entered.id
  }
  return { record, ids }
}

function must(result: ReturnType<typeof apply>): RoomRecord {
  if (!result.ok) throw new Error(`evento recusado: ${result.error}`)
  return result.record
}

describe('entrada na sala', () => {
  it('faz de quem criou a sala a pessoa admin', () => {
    const { record, ids } = fourPeople()
    expect(record.state.adminId).toBe(ids.Ana)
    expect(controllerId(record.state)).toBe(ids.Ana)
    expect(record.state.members.map((member) => member.name)).toEqual([
      'Ana',
      'Bruno',
      'Carla',
      'Diego',
    ])
  })

  it('devolve o controle a quem criou a sala, mesmo que tenha entrado depois', () => {
    let record = newRoom()
    const bruno = enter(record, 'Bruno')
    record = bruno.record
    expect(record.state.adminId).toBe(bruno.id)
    const ana = enter(record, 'Ana', T0 + 10)
    expect(ana.record.state.adminId).toBe(ana.id)
  })

  it('recusa a nona pessoa', () => {
    let record = newRoom()
    for (let index = 0; index < MAX_MEMBERS; index += 1) {
      record = enter(record, `Pessoa${index}`).record
    }
    const extra = join(record, { key: 'key-extra', name: 'Extra', color: 'blue' }, T0)
    expect(extra.memberId).toBeNull()
    expect(extra.rejected).toBe('full')
  })

  it('recusa apelido vazio e cor desconhecida', () => {
    const record = newRoom()
    expect(join(record, { key: 'k', name: '   ', color: 'blue' }, T0).rejected).toBe('invalid')
    expect(
      join(record, { key: 'k', name: 'Ana', color: 'ciano' as AvatarColor }, T0).rejected,
    ).toBe('invalid')
  })

  it('reconhece quem volta com a mesma chave em vez de criar outra pessoa', () => {
    const { record, ids } = fourPeople()
    const dropped = disconnect(record, ids.Bruno, T0 + 1000)
    const back = join(dropped, { key: 'key-bruno', name: 'Bruno', color: 'blue' }, T0 + 2000)
    expect(back.memberId).toBe(ids.Bruno)
    expect(back.record.state.members).toHaveLength(4)
    expect(back.record.state.members.find((member) => member.id === ids.Bruno)?.connected).toBe(
      true,
    )
  })

  it('não expõe as chaves secretas no estado público', () => {
    const { record } = fourPeople()
    expect(JSON.stringify(record.state)).not.toContain('key-ana')
  })
})

describe('ciclo de foco e pausa', () => {
  it('só quem controla o timer começa o foco', () => {
    const { record, ids } = fourPeople()
    expect(apply(record, ids.Bruno, { type: 'start' }, T0).error).toBe('not_allowed')
    const started = must(apply(record, ids.Ana, { type: 'start' }, T0))
    expect(started.state.phase).toBe('focus')
    expect(started.state.cycle).toBe(1)
    expect(started.state.phaseEndsAt).toBe(T0 + FOCUS)
  })

  it('passa do foco para a pausa e da pausa para o foco seguinte sozinho', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))

    const early = tick(room, T0 + FOCUS - 1)
    expect(early.changed).toBe(false)

    room = tick(room, T0 + FOCUS).record
    expect(room.state.phase).toBe('break')
    expect(room.state.phaseEndsAt).toBe(T0 + FOCUS + BREAK)
    expect(room.state.focusedMs).toBe(FOCUS)

    room = tick(room, T0 + FOCUS + BREAK).record
    expect(room.state.phase).toBe('focus')
    expect(room.state.cycle).toBe(2)
  })

  it('depois do último foco vem a pausa longa, e só então o resumo', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    const cycles = RHYTHMS.long.cycles
    const lastFocusEnds = T0 + cycles * FOCUS + (cycles - 1) * BREAK
    // Um alarme muito atrasado alcança todas as fases de uma vez.
    room = tick(room, lastFocusEnds).record
    expect(room.state.phase).toBe('break')
    expect(room.state.cycle).toBe(cycles)
    expect(room.state.phaseEndsAt).toBe(lastFocusEnds + FINAL_BREAK)

    room = tick(room, lastFocusEnds + FINAL_BREAK).record
    expect(room.state.phase).toBe('ended')
    expect(room.state.phaseEndsAt).toBeNull()
    expect(room.state.focusedMs).toBe(cycles * FOCUS)
    expect(room.state.restedMs).toBe((cycles - 1) * BREAK + FINAL_BREAK)
    expect(sessionMs(RHYTHMS.long)).toBe(130 * 60_000)
  })

  it('a sessão curta tem um foco e uma pausa', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'set_rhythm', rhythm: 'short' }, T0))
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS).record
    expect(room.state.phase).toBe('break')
    expect(room.state.phaseEndsAt).toBe(T0 + FOCUS + RHYTHMS.short.finalBreakMs)
    room = tick(room, T0 + FOCUS + RHYTHMS.short.finalBreakMs).record
    expect(room.state.phase).toBe('ended')
    expect(sessionMs(RHYTHMS.short)).toBe(30 * 60_000)
  })

  it('pular a pausa final leva direto ao resumo', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'set_rhythm', rhythm: 'short' }, T0))
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'skip' }, T0 + 1000))
    expect(room.state.phase).toBe('break')
    room = must(apply(room, ids.Ana, { type: 'skip' }, T0 + 2000))
    expect(room.state.phase).toBe('ended')
  })

  it('pausa o relógio de todos e retoma de onde parou', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'pause' }, T0 + 60_000))
    expect(room.state.phaseEndsAt).toBeNull()
    expect(room.state.paused).toEqual({ remainingMs: FOCUS - 60_000, by: ids.Ana })
    expect(remainingMs(room.state, T0 + 999_999)).toBe(FOCUS - 60_000)
    expect(tick(room, T0 + FOCUS * 2).changed).toBe(false)

    room = must(apply(room, ids.Ana, { type: 'resume' }, T0 + 300_000))
    expect(room.state.phaseEndsAt).toBe(T0 + 300_000 + FOCUS - 60_000)
    expect(room.state.focusedMs).toBe(60_000)
  })

  it('estica a pausa em 5 minutos', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'skip' }, T0 + 1000))
    expect(room.state.phase).toBe('break')
    const before = room.state.phaseEndsAt ?? 0
    room = must(apply(room, ids.Ana, { type: 'extend' }, T0 + 2000))
    expect(room.state.phaseEndsAt).toBe(before + EXTEND_MS)
  })

  it('volta para o começo se o foco termina sem ninguém para esperar', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    // Todo mundo saiu pelo botão: ninguém vai voltar para este foco.
    for (const id of Object.values(ids)) room = must(apply(room, id, { type: 'leave' }, T0 + 1000))
    room = tick(room, T0 + FOCUS).record
    expect(room.state.phase).toBe('lobby')
    expect(room.state.phaseEndsAt).toBeNull()
  })

  it('com todo mundo caído o foco ainda termina, mas a sala não começa outro sozinha', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    // As conexões caíram (celular dormindo, por exemplo), sem ninguém sair pelo botão.
    for (const id of Object.values(ids)) room = disconnect(room, id, T0 + 1000)
    room = tick(room, T0 + FOCUS).record
    expect(room.state).toMatchObject({ phase: 'break', cycle: 1, phaseEndsAt: T0 + FOCUS + BREAK })
    room = tick(room, T0 + FOCUS + BREAK).record
    expect(room.state.phase).toBe('lobby')
    expect(room.state.phaseEndsAt).toBeNull()
  })

  it('"mais uma rodada" limpa o resumo e mantém as pessoas', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'end' }, T0 + 5000))
    expect(room.state.phase).toBe('ended')
    room = must(apply(room, ids.Ana, { type: 'again' }, T0 + 6000))
    expect(room.state.phase).toBe('lobby')
    expect(room.state.focusedMs).toBe(0)
    expect(room.state.members).toHaveLength(4)
  })
})

describe('começar ao entrar', () => {
  function autoRoom(): RoomRecord {
    return createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'long', ownerKey: 'chave-sem-dono', now: T0, startOnJoin: true })
  }

  it('começa o primeiro foco quando a primeira pessoa entra, sem passar pela antessala', () => {
    const room = autoRoom()
    expect(room.state.phase).toBe('lobby')
    expect(room.state.startOnJoin).toBe(true)
    const { record, id } = enter(room, 'Ana', T0 + 60_000)
    expect(record.state.phase).toBe('focus')
    expect(record.state.cycle).toBe(1)
    expect(record.state.phaseEndsAt).toBe(T0 + 60_000 + FOCUS)
    expect(record.state.startOnJoin).toBeUndefined()
    // Quem chega primeiro vira o anfitrião, como em qualquer sala sem dono.
    expect(record.state.adminId).toBe(id)
  })

  it('quem chega depois entra no relógio que já corre', () => {
    const first = enter(autoRoom(), 'Ana', T0)
    const second = enter(first.record, 'Bruno', T0 + 60_000)
    expect(second.record.state.phase).toBe('focus')
    expect(second.record.state.phaseEndsAt).toBe(T0 + FOCUS)
  })

  it('a primeira pessoa colhe o tomate desse foco', () => {
    const { record } = enter(autoRoom(), 'Ana', T0)
    const room = tick(record, T0 + FOCUS).record
    expect(room.state.phase).toBe('break')
    expect(room.state.harvest).toBe(1)
  })

  it('uma entrada recusada não começa nada', () => {
    const result = join(autoRoom(), { key: 'key-ana', name: '   ', color: 'tomato' }, T0)
    expect(result.memberId).toBeNull()
    expect(result.record.state.phase).toBe('lobby')
    expect(result.record.state.startOnJoin).toBe(true)
  })

  it('vale uma vez só: "mais uma rodada" volta para a antessala de sempre', () => {
    const { record, id } = enter(autoRoom(), 'Ana', T0)
    let room = must(apply(record, id, { type: 'end' }, T0 + 1000))
    room = must(apply(room, id, { type: 'again' }, T0 + 2000))
    expect(room.state.phase).toBe('lobby')
    room = enter(room, 'Bruno', T0 + 3000).record
    expect(room.state.phase).toBe('lobby')
  })

  it('as outras salas continuam esperando o "Começar"', () => {
    const { record } = enter(newRoom(), 'Ana', T0)
    expect(record.state.phase).toBe('lobby')
    expect(record.state).not.toHaveProperty('startOnJoin')
  })
})

describe('focos completos de cada pessoa', () => {
  const countOf = (room: RoomRecord, id: string) => room.state.members.find((member) => member.id === id)?.focusCount

  it('conta o foco que chega ao fim do tempo para quem está na sala', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    // Diego cai perto do fim, ainda dentro do tempo em que guarda o lugar: a conexão falhou, o foco ele fez.
    room = disconnect(room, ids.Diego, T0 + FOCUS - 1000)
    room = must(apply(room, ids.Carla, { type: 'away', on: true }, T0 + 2000))
    room = tick(room, T0 + FOCUS).record
    expect(countOf(room, ids.Ana)).toBe(1)
    expect(countOf(room, ids.Bruno)).toBe(1)
    expect(countOf(room, ids.Diego)).toBe(1)
    // Quem saiu da mesa não fez o foco junto.
    expect(countOf(room, ids.Carla)).toBe(0)

    room = tick(room, T0 + FOCUS + BREAK + FOCUS).record
    expect(countOf(room, ids.Ana)).toBe(2)
  })

  it('quem caiu bem antes do fim e não voltou não conta', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = disconnect(room, ids.Diego, T0 + FOCUS - DISCONNECT_GRACE_MS - 1000)
    room = tick(room, T0 + FOCUS).record
    expect(room.state.members.some((member) => member.id === ids.Diego)).toBe(false)
    expect(room.state.harvest).toBe(3)
  })

  it('pular o foco ou encerrar no meio não conta', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'skip' }, T0 + 1000))
    expect(countOf(room, ids.Ana)).toBe(0)
    room = tick(room, T0 + 1000 + BREAK).record
    expect(room.state.phase).toBe('focus')
    room = must(apply(room, ids.Ana, { type: 'end' }, T0 + 2000 + BREAK))
    expect(countOf(room, ids.Ana)).toBe(0)
  })

  it('continua contando depois de "mais uma rodada"', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'set_rhythm', rhythm: 'short' }, T0))
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS + RHYTHMS.short.finalBreakMs).record
    expect(room.state.phase).toBe('ended')
    const again = T0 + FOCUS + RHYTHMS.short.finalBreakMs + 1000
    room = must(apply(room, ids.Ana, { type: 'again' }, again))
    room = must(apply(room, ids.Ana, { type: 'start' }, again))
    room = tick(room, again + FOCUS).record
    expect(countOf(room, ids.Ana)).toBe(2)
  })
})

describe('colheita da sala', () => {
  const countOf = (room: RoomRecord, id: string) => room.state.members.find((member) => member.id === id)?.focusCount

  it('cada pessoa que fez o foco junto põe um tomate na cesta', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    expect(room.state.harvest).toBe(0)
    room = tick(room, T0 + FOCUS).record
    expect(room.state.harvest).toBe(4)
    expect(room.state.roundHarvest).toBe(4)
    expect(room.state.lastHarvest).toEqual({
      cycle: 1,
      pickers: ['Ana', 'Bruno', 'Carla', 'Diego'].map((who) => ({ id: ids[who], name: who, color: 'tomato' })),
      everyone: true,
    })
    // A colheita é mostrada na pausa e some quando o próximo foco começa.
    room = tick(room, T0 + FOCUS + BREAK).record
    expect(room.state.phase).toBe('focus')
    expect(room.state.lastHarvest).toBeNull()
  })

  it('o exemplo da sala de quatro focos: quem ficou um foco colhe um, quem ficou todos colhe quatro', () => {
    let room = newRoom()
    const x = enter(room, 'Xavier')
    room = must(apply(x.record, x.id, { type: 'start' }, T0))
    const cycle = FOCUS + BREAK
    room = tick(room, T0 + FOCUS).record

    // Zuleica chega no começo do foco 2 e sai durante o foco 3.
    room = tick(room, T0 + cycle).record
    expect(room.state).toMatchObject({ phase: 'focus', cycle: 2 })
    const z = enter(room, 'Zuleica', T0 + cycle + 60_000)
    room = must(apply(z.record, z.id, { type: 'set_task', text: 'Revisar o contrato' }, T0 + cycle + 61_000))
    room = tick(room, T0 + cycle + FOCUS).record
    expect(room.state.lastHarvest?.everyone).toBe(true)
    expect(countOf(room, z.id)).toBe(1)
    room = tick(room, T0 + 2 * cycle + 60_000).record
    expect(room.state).toMatchObject({ phase: 'focus', cycle: 3 })
    room = must(apply(room, z.id, { type: 'leave' }, T0 + 2 * cycle + 60_000))

    room = tick(room, T0 + 3 * cycle + FOCUS).record
    expect(room.state.phase).toBe('break')
    expect(countOf(room, x.id)).toBe(4)
    // O tomate de quem saiu continua na cesta.
    expect(room.state.harvest).toBe(5)
    expect(room.state.roundHarvest).toBe(5)
  })

  it('quem entra depois da metade do foco colhe só a partir do próximo', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    const early = enter(room, 'Elisa', T0 + FOCUS / 2 - 1000)
    room = early.record
    const late = enter(room, 'Lucas', T0 + FOCUS / 2 + 1000)
    room = late.record
    expect(room.state.members.find((member) => member.id === late.id)?.lateForFocus).toBe(true)

    room = tick(room, T0 + FOCUS).record
    expect(countOf(room, early.id)).toBe(1)
    expect(countOf(room, late.id)).toBe(0)
    expect(room.state.harvest).toBe(5)
    expect(room.state.lastHarvest?.everyone).toBe(false)
    expect(room.state.members.find((member) => member.id === late.id)?.lateForFocus).toBe(false)

    room = tick(room, T0 + FOCUS + BREAK + FOCUS).record
    expect(countOf(room, late.id)).toBe(1)
  })

  it('a metade conta o tempo de foco, não o relógio: o foco pausado não anda', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'pause' }, T0 + FOCUS / 4))
    // Uma hora depois, o foco segue com três quartos pela frente.
    const late = enter(room, 'Lucas', T0 + 60 * 60_000)
    expect(late.record.state.members.find((member) => member.id === late.id)?.lateForFocus).toBeUndefined()
  })

  it('quem volta depois de uma queda curta não vira atrasado', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = disconnect(room, ids.Diego, T0 + FOCUS - 120_000 + 1)
    room = enter(room, 'Diego', T0 + FOCUS - 60_000).record
    room = tick(room, T0 + FOCUS).record
    expect(countOf(room, ids.Diego)).toBe(1)
  })

  describe('lugar guardado de quem caiu', () => {
    const MINUTE = 60_000
    const memberOf = (room: RoomRecord, id: string) => room.state.members.find((member) => member.id === id)
    /** A conexão cai em `at` e, passada a tolerância, a pessoa sai da lista. */
    const dropOut = (room: RoomRecord, id: string, at: number) =>
      tick(disconnect(room, id, at), at + DISCONNECT_GRACE_MS).record

    it('o celular dormiu no meio do foco: quem volta no mesmo foco retoma o lugar e colhe', () => {
      let room = newRoom()
      const ana = enter(room, 'Ana')
      room = must(apply(ana.record, ana.id, { type: 'start' }, T0))
      room = must(apply(room, ana.id, { type: 'set_task', text: 'Escrever o relatório' }, T0 + 1000))
      room = dropOut(room, ana.id, T0 + 3 * MINUTE)
      expect(room.state.members).toEqual([])

      // Volta com o foco bem depois da metade.
      const back = enter(room, 'Ana', T0 + FOCUS - 5 * MINUTE)
      room = back.record
      expect(back.id).toBe(ana.id)
      expect(memberOf(room, ana.id)).toMatchObject({
        task: 'Escrever o relatório',
        connected: true,
        disconnectedAt: null,
        lateForFocus: false,
      })
      expect(room.state.adminId).toBe(ana.id)

      room = tick(room, T0 + FOCUS).record
      expect(room.state.phase).toBe('break')
      expect(countOf(room, ana.id)).toBe(1)
      expect(room.state.harvest).toBe(1)
    })

    it('quem já tinha chegado atrasado continua atrasado ao voltar', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      const late = enter(room, 'Lucas', T0 + FOCUS / 2 + MINUTE)
      room = dropOut(late.record, late.id, T0 + FOCUS / 2 + 2 * MINUTE)
      expect(memberOf(room, late.id)).toBeUndefined()

      const back = enter(room, 'Lucas', T0 + FOCUS - MINUTE)
      expect(back.id).toBe(late.id)
      expect(memberOf(back.record, late.id)?.lateForFocus).toBe(true)
      room = tick(back.record, T0 + FOCUS).record
      expect(countOf(room, late.id)).toBe(0)
    })

    it('quem caiu num foco e só volta no seguinte é tratado como quem chega', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = tick(room, T0 + FOCUS).record
      room = tick(room, T0 + FOCUS + BREAK).record
      expect(room.state).toMatchObject({ phase: 'focus', cycle: 2 })
      const second = T0 + FOCUS + BREAK
      room = must(apply(room, ids.Diego, { type: 'set_task', text: 'Fechar a planilha' }, second + 1000))
      room = must(apply(room, ids.Diego, { type: 'toggle_done' }, second + 2000))
      room = dropOut(room, ids.Diego, second + 3 * MINUTE)

      // O foco 2 acabou sem ele; ele volta depois da metade do foco 3.
      room = tick(room, second + FOCUS).record
      room = tick(room, second + FOCUS + BREAK).record
      expect(room.state).toMatchObject({ phase: 'focus', cycle: 3 })
      const third = second + FOCUS + BREAK
      const back = enter(room, 'Diego', third + FOCUS / 2 + MINUTE)
      expect(back.id).toBe(ids.Diego)
      const diego = memberOf(back.record, ids.Diego)
      // Guarda o que já tinha: o foco 1 colhido e a tarefa, com o registro do foco em que caiu.
      expect(diego).toMatchObject({ focusCount: 1, task: 'Fechar a planilha', taskDone: false, lateForFocus: true })
      expect(diego?.log).toContainEqual({ cycle: 2, task: 'Fechar a planilha', done: true })

      room = tick(back.record, third + FOCUS).record
      expect(countOf(room, ids.Diego)).toBe(1)
      room = tick(room, third + FOCUS + BREAK + FOCUS).record
      expect(countOf(room, ids.Diego)).toBe(2)
    })

    it('quem volta no foco seguinte antes da metade colhe esse foco', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      room = tick(room, T0 + FOCUS).record
      room = tick(room, T0 + FOCUS + BREAK).record
      const second = T0 + FOCUS + BREAK
      const back = enter(room, 'Diego', second + MINUTE)
      expect(memberOf(back.record, ids.Diego)).toMatchObject({ focusCount: 0, lateForFocus: false })
      room = tick(back.record, second + FOCUS).record
      expect(countOf(room, ids.Diego)).toBe(1)
    })

    it('quem estava no foco e volta na pausa colhe o tomate dele', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      room = tick(room, T0 + FOCUS).record
      // Enquanto ele não volta, o tomate dele não está na cesta.
      expect(room.state.harvest).toBe(3)
      expect(room.state.lastHarvest?.pickers.map((picker) => picker.name)).toEqual(['Ana', 'Bruno', 'Carla'])

      const back = enter(room, 'Diego', T0 + FOCUS + MINUTE)
      room = back.record
      expect(back.id).toBe(ids.Diego)
      expect(memberOf(room, ids.Diego)).toMatchObject({ focusCount: 1, lateForFocus: false })
      expect(room.state).toMatchObject({ harvest: 4, roundHarvest: 4 })
      expect(room.state.lastHarvest).toMatchObject({ cycle: 1, everyone: true })
      expect(room.state.lastHarvest?.pickers.map((picker) => picker.name)).toEqual(['Ana', 'Bruno', 'Carla', 'Diego'])

      // Colhe uma vez só: cair e voltar de novo na mesma pausa não soma outro.
      room = dropOut(room, ids.Diego, T0 + FOCUS + 2 * MINUTE)
      room = enter(room, 'Diego', T0 + FOCUS + 4 * MINUTE + 1000).record
      expect(memberOf(room, ids.Diego)?.focusCount).toBe(1)
      expect(room.state.harvest).toBe(4)
    })

    it('sozinha, com o celular dormindo até depois do fim do foco: a pausa começa e o tomate espera', () => {
      let room = newRoom()
      const ana = enter(room, 'Ana')
      room = must(apply(ana.record, ana.id, { type: 'start' }, T0))
      room = dropOut(room, ana.id, T0 + 3 * MINUTE)

      room = tick(room, T0 + FOCUS).record
      expect(room.state).toMatchObject({ phase: 'break', cycle: 1, harvest: 0, roundHarvest: 0 })
      expect(room.state.lastHarvest).toEqual({ cycle: 1, pickers: [], everyone: false })

      const back = enter(room, 'Ana', T0 + FOCUS + MINUTE)
      room = back.record
      expect(back.id).toBe(ana.id)
      expect(countOf(room, ana.id)).toBe(1)
      expect(room.state).toMatchObject({ harvest: 1, roundHarvest: 1 })
      expect(room.state.lastHarvest).toEqual({
        cycle: 1,
        pickers: [{ id: ana.id, name: 'Ana', color: 'tomato' }],
        everyone: false,
      })
      // Com ela de volta, a sessão segue.
      room = tick(room, T0 + FOCUS + BREAK).record
      expect(room.state).toMatchObject({ phase: 'focus', cycle: 2 })
    })

    it('quem só volta depois da pausa encontra a antessala e ainda colhe', () => {
      let room = newRoom()
      const ana = enter(room, 'Ana')
      room = must(apply(ana.record, ana.id, { type: 'start' }, T0))
      room = must(apply(room, ana.id, { type: 'set_task', text: 'Escrever o relatório' }, T0 + 1000))
      room = dropOut(room, ana.id, T0 + 3 * MINUTE)
      room = tick(room, T0 + FOCUS).record
      room = tick(room, T0 + FOCUS + BREAK).record
      expect(room.state.phase).toBe('lobby')

      const back = enter(room, 'Ana', T0 + 2 * 60 * MINUTE)
      room = back.record
      expect(back.id).toBe(ana.id)
      expect(memberOf(room, ana.id)).toMatchObject({ focusCount: 1, task: 'Escrever o relatório', log: [] })
      // A rodada já foi zerada: o tomate vai para a cesta da sala.
      expect(room.state).toMatchObject({ phase: 'lobby', harvest: 1, roundHarvest: 0, adminId: ana.id })
    })

    it('o tomate deixa de esperar quando o foco seguinte começa', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      room = tick(room, T0 + FOCUS).record
      room = tick(room, T0 + FOCUS + BREAK).record
      expect(room.state).toMatchObject({ phase: 'focus', cycle: 2, harvest: 3 })
      const back = enter(room, 'Diego', T0 + FOCUS + BREAK + MINUTE)
      expect(memberOf(back.record, ids.Diego)?.focusCount).toBe(0)
      expect(back.record.state.harvest).toBe(3)
    })

    it('pular a pausa também encerra a espera', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      room = tick(room, T0 + FOCUS).record
      room = must(apply(room, ids.Ana, { type: 'skip' }, T0 + FOCUS + MINUTE))
      expect(room.state).toMatchObject({ phase: 'focus', cycle: 2 })
      const back = enter(room, 'Diego', T0 + FOCUS + 2 * MINUTE)
      expect(memberOf(back.record, ids.Diego)?.focusCount).toBe(0)
      expect(back.record.state.harvest).toBe(3)
    })

    it('quem tinha chegado atrasado ou estava em "Volto já" não tem tomate esperando', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = must(apply(room, ids.Diego, { type: 'away', on: true }, T0 + MINUTE))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      const late = enter(room, 'Lucas', T0 + FOCUS / 2 + MINUTE)
      room = dropOut(late.record, late.id, T0 + FOCUS / 2 + 2 * MINUTE)
      room = tick(room, T0 + FOCUS).record
      expect(room.state.harvest).toBe(3)

      room = enter(room, 'Diego', T0 + FOCUS + MINUTE).record
      room = enter(room, 'Lucas', T0 + FOCUS + MINUTE).record
      expect(memberOf(room, ids.Diego)?.focusCount).toBe(0)
      expect(memberOf(room, late.id)?.focusCount).toBe(0)
      expect(room.state.harvest).toBe(3)
    })

    it('foco pulado não deixa tomate esperando', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      room = must(apply(room, ids.Ana, { type: 'skip' }, T0 + 10 * MINUTE))
      expect(room.state.phase).toBe('break')
      const back = enter(room, 'Diego', T0 + 11 * MINUTE)
      expect(memberOf(back.record, ids.Diego)?.focusCount).toBe(0)
      expect(back.record.state.harvest).toBe(0)
    })

    it('na tela final, o tomate do último foco ainda pode ser colhido', () => {
      let room = createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'short', ownerKey: 'key-ana', now: T0 })
      const ana = enter(room, 'Ana')
      const bruno = enter(ana.record, 'Bruno')
      room = must(apply(bruno.record, ana.id, { type: 'start' }, T0))
      room = dropOut(room, bruno.id, T0 + 3 * MINUTE)
      const focus = RHYTHMS.short.focusMs
      room = tick(room, T0 + focus).record
      room = tick(room, T0 + focus + RHYTHMS.short.finalBreakMs).record
      expect(room.state).toMatchObject({ phase: 'ended', roundHarvest: 1 })

      const back = enter(room, 'Bruno', T0 + focus + 30 * MINUTE)
      expect(back.id).toBe(bruno.id)
      expect(memberOf(back.record, bruno.id)?.focusCount).toBe(1)
      expect(back.record.state).toMatchObject({ phase: 'ended', harvest: 2, roundHarvest: 2, lastHarvest: null })
    })

    it('um alarme atrasado respeita a ordem: quem caiu durante o foco estava nele', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      // O relógio da sala só roda de novo no fim do foco, bem depois da tolerância do Diego.
      room = disconnect(room, ids.Diego, T0 + 3 * MINUTE)
      room = tick(room, T0 + FOCUS).record
      expect(memberOf(room, ids.Diego)).toBeUndefined()
      expect(room.state.harvest).toBe(3)
      const back = enter(room, 'Diego', T0 + FOCUS + MINUTE)
      expect(memberOf(back.record, ids.Diego)?.focusCount).toBe(1)
      expect(back.record.state.harvest).toBe(4)
    })

    it('sair pelo botão não guarda o lugar', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = must(apply(room, ids.Diego, { type: 'leave' }, T0 + 3 * MINUTE))
      const back = enter(room, 'Diego', T0 + FOCUS - MINUTE)
      expect(back.id).not.toBe(ids.Diego)
      expect(memberOf(back.record, back.id)?.lateForFocus).toBe(true)
    })

    it('o lugar não passa de uma rodada para a outra', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      room = must(apply(room, ids.Ana, { type: 'end' }, T0 + 10 * MINUTE))
      room = must(apply(room, ids.Ana, { type: 'again' }, T0 + 11 * MINUTE))
      room = must(apply(room, ids.Ana, { type: 'start' }, T0 + 12 * MINUTE))
      const back = enter(room, 'Diego', T0 + 12 * MINUTE + FOCUS - MINUTE)
      expect(back.id).not.toBe(ids.Diego)
      expect(memberOf(back.record, back.id)?.lateForFocus).toBe(true)
    })

    it('com a sala cheia a pessoa espera, e o lugar continua guardado', () => {
      const { record, ids } = fourPeople()
      let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
      room = dropOut(room, ids.Diego, T0 + 3 * MINUTE)
      const extras: string[] = []
      while (room.state.members.length < MAX_MEMBERS) {
        const extra = enter(room, `Extra${extras.length}`, T0 + 6 * MINUTE)
        room = extra.record
        extras.push(extra.id)
      }
      const hello = { key: 'key-diego', name: 'Diego', color: 'tomato' as AvatarColor }
      expect(join(room, hello, T0 + 7 * MINUTE).rejected).toBe('full')
      room = must(apply(room, extras[0], { type: 'leave' }, T0 + 8 * MINUTE))
      expect(join(room, hello, T0 + FOCUS - MINUTE).memberId).toBe(ids.Diego)
    })

    it('a sala guarda só os lugares mais recentes', () => {
      let room = newRoom()
      const ana = enter(room, 'Ana')
      room = must(apply(ana.record, ana.id, { type: 'start' }, T0))
      const visitors: string[] = []
      for (let index = 0; index < MAX_SEATS + 1; index += 1) {
        const visitor = enter(room, `Visita${index}`, T0 + MINUTE)
        visitors.push(visitor.id)
        room = dropOut(visitor.record, visitor.id, T0 + MINUTE + index)
      }
      expect(Object.keys(room.seats ?? {})).toHaveLength(MAX_SEATS)
      expect(enter(room, 'Visita0', T0 + 10 * MINUTE).id).not.toBe(visitors[0])
      expect(enter(room, `Visita${MAX_SEATS}`, T0 + 10 * MINUTE).id).toBe(visitors[MAX_SEATS])
    })
  })

  it('pular o foco não colhe', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'skip' }, T0 + 1000))
    expect(room.state.harvest).toBe(0)
    expect(room.state.lastHarvest).toBeNull()
  })

  it('a cesta acumula de rodada em rodada; a contagem da rodada recomeça', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'set_rhythm', rhythm: 'short' }, T0))
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS + RHYTHMS.short.finalBreakMs).record
    expect(room.state.phase).toBe('ended')
    expect(room.state.roundHarvest).toBe(4)
    const again = T0 + FOCUS + RHYTHMS.short.finalBreakMs + 1000
    room = must(apply(room, ids.Ana, { type: 'again' }, again))
    expect(room.state.roundHarvest).toBe(0)
    room = must(apply(room, ids.Bruno, { type: 'away', on: true }, again))
    room = must(apply(room, ids.Ana, { type: 'start' }, again))
    room = tick(room, again + FOCUS).record
    expect(room.state.harvest).toBe(7)
    expect(room.state.roundHarvest).toBe(3)
  })

  it('sala guardada antes da colheita começa a cesta do zero', () => {
    const { record, ids } = fourPeople()
    const old = structuredClone(record)
    delete old.state.harvest
    delete old.state.roundHarvest
    delete old.state.lastHarvest
    let room = must(apply(old, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS).record
    expect(room.state.harvest).toBe(4)
    expect(room.state.roundHarvest).toBe(4)
  })
})

describe('tarefas, check-in e resumo', () => {
  it('guarda o que cada pessoa fez em cada ciclo', () => {
    const { record, ids } = fourPeople()
    let room = must(
      apply(record, ids.Diego, { type: 'set_task', text: '  Corrigir   cálculo de frete ' }, T0),
    )
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Diego, { type: 'toggle_done' }, T0 + 1000))
    room = tick(room, T0 + FOCUS).record
    const diego = room.state.members.find((member) => member.id === ids.Diego)
    expect(diego?.log).toEqual([{ cycle: 1, task: 'Corrigir cálculo de frete', done: true }])
  })

  it('o check-in da pausa corrige o resumo do ciclo', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Bruno, { type: 'set_task', text: 'Testes do cupom' }, T0))
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS).record
    room = must(apply(room, ids.Bruno, { type: 'checkin', result: 'done' }, T0 + FOCUS + 1))
    const bruno = room.state.members.find((member) => member.id === ids.Bruno)
    expect(bruno?.checkin).toBe('done')
    expect(bruno?.log[0].done).toBe(true)
  })

  it('quem terminou fica sem tarefa para escolher a próxima; quem volta atrás recupera', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Bruno, { type: 'set_task', text: 'Testes do cupom' }, T0))
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS).record
    const bruno = () => room.state.members.find((member) => member.id === ids.Bruno)

    room = must(apply(room, ids.Bruno, { type: 'checkin', result: 'done' }, T0 + FOCUS + 1))
    expect(bruno()?.task).toBe('')

    room = must(apply(room, ids.Bruno, { type: 'checkin', result: 'continue' }, T0 + FOCUS + 2))
    expect(bruno()?.task).toBe('Testes do cupom')
    expect(bruno()?.log[0].done).toBe(false)
  })

  it('não aceita check-in fora da pausa', () => {
    const { record, ids } = fourPeople()
    expect(apply(record, ids.Bruno, { type: 'checkin', result: 'done' }, T0).error).toBe(
      'wrong_phase',
    )
  })
})

describe('chat', () => {
  it('fica fechado durante o foco e abre na pausa', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    expect(apply(room, ids.Diego, { type: 'chat', text: 'oi' }, T0 + 1).error).toBe('wrong_phase')

    room = tick(room, T0 + FOCUS).record
    room = must(
      apply(room, ids.Diego, { type: 'chat', text: 'Frete resolvido, era arredondamento.' }, T0 + FOCUS + 1),
    )
    expect(room.state.chat).toHaveLength(1)
    expect(room.state.chat[0]).toMatchObject({ name: 'Diego', text: 'Frete resolvido, era arredondamento.' })
  })

  it('continua visível no foco seguinte e só some com o fim da sessão', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS).record
    room = must(apply(room, ids.Carla, { type: 'chat', text: 'Boa!' }, T0 + FOCUS + 1))
    room = tick(room, T0 + FOCUS + BREAK).record
    expect(room.state.phase).toBe('focus')
    expect(room.state.chat).toHaveLength(1)
    expect(apply(room, ids.Carla, { type: 'chat', text: 'oi' }, T0 + FOCUS + BREAK + 1).error).toBe('wrong_phase')

    room = must(apply(room, ids.Ana, { type: 'end' }, T0 + FOCUS + BREAK + 2))
    expect(room.state.chat).toEqual([])
  })
})

describe('pedidos de quem não controla o timer', () => {
  it('participante pede pausa e a admin aceita', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Diego, { type: 'request', kind: 'pause' }, T0 + 1000))
    room = must(apply(room, ids.Diego, { type: 'request', kind: 'pause' }, T0 + 1500))
    expect(room.state.requests).toHaveLength(1)

    const requestId = room.state.requests[0].id
    room = must(apply(room, ids.Ana, { type: 'resolve_request', id: requestId, accept: true }, T0 + 2000))
    expect(room.state.paused?.by).toBe(ids.Ana)
    expect(room.state.requests).toEqual([])
  })

  it('participante pede mais 5 minutos e a admin recusa', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = tick(room, T0 + FOCUS).record
    const endsAt = room.state.phaseEndsAt
    room = must(apply(room, ids.Diego, { type: 'request', kind: 'extend' }, T0 + FOCUS + 1))
    const requestId = room.state.requests[0].id
    room = must(
      apply(room, ids.Ana, { type: 'resolve_request', id: requestId, accept: false }, T0 + FOCUS + 2),
    )
    expect(room.state.requests).toEqual([])
    expect(room.state.phaseEndsAt).toBe(endsAt)
  })

  it('quem controla o timer não pede: decide', () => {
    const { record, ids } = fourPeople()
    const room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    expect(apply(room, ids.Ana, { type: 'request', kind: 'pause' }, T0 + 1).error).toBe(
      'not_allowed',
    )
  })
})

describe('controle da sala', () => {
  it('com "todos controlam", qualquer pessoa começa e pausa', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'set_control', control: 'everyone' }, T0))
    expect(canControl(room.state, ids.Bruno)).toBe(true)
    room = must(apply(room, ids.Bruno, { type: 'start' }, T0))
    room = must(apply(room, ids.Carla, { type: 'pause' }, T0 + 1000))
    expect(room.state.paused?.by).toBe(ids.Carla)
  })

  it('passa o controle para a pessoa mais antiga quando a admin cai, e devolve quando ela volta', () => {
    const { record, ids } = fourPeople()
    let room = disconnect(record, ids.Ana, T0 + 1000)
    expect(room.state.adminId).toBe(ids.Ana)
    expect(room.state.actingAdminId).toBe(ids.Bruno)
    expect(canControl(room.state, ids.Bruno)).toBe(true)
    expect(canControl(room.state, ids.Carla)).toBe(false)

    room = join(room, { key: 'key-ana', name: 'Ana', color: 'tomato' }, T0 + 5000).record
    expect(room.state.actingAdminId).toBeNull()
    expect(controllerId(room.state)).toBe(ids.Ana)
  })

  it('promove de vez outra pessoa quando a admin passa do tempo de espera', () => {
    const { record, ids } = fourPeople()
    let room = disconnect(record, ids.Ana, T0)
    room = tick(room, T0 + DISCONNECT_GRACE_MS).record
    expect(room.state.members.map((member) => member.name)).toEqual(['Bruno', 'Carla', 'Diego'])
    expect(room.state.adminId).toBe(ids.Bruno)
    expect(room.state.actingAdminId).toBeNull()
  })

  it('a admin escolhe quem assume ao sair', () => {
    const { record, ids } = fourPeople()
    const result = apply(record, ids.Ana, { type: 'leave', successorId: ids.Carla }, T0)
    expect(result.ok).toBe(true)
    expect(result.record.state.adminId).toBe(ids.Carla)
    expect(result.effects).toEqual([{ type: 'removed', memberId: ids.Ana, reason: 'left' }])
  })

  it('remove uma pessoa, que pode voltar pelo link', () => {
    const { record, ids } = fourPeople()
    expect(apply(record, ids.Bruno, { type: 'kick', memberId: ids.Diego }, T0).error).toBe(
      'not_allowed',
    )
    const result = apply(record, ids.Ana, { type: 'kick', memberId: ids.Diego }, T0)
    expect(result.record.state.members).toHaveLength(3)
    expect(result.effects).toEqual([{ type: 'removed', memberId: ids.Diego, reason: 'kicked' }])

    const back = join(result.record, { key: 'key-diego', name: 'Diego', color: 'green' }, T0 + 1)
    expect(back.memberId).not.toBeNull()
    expect(back.memberId).not.toBe(ids.Diego)
  })

  it('só troca o ritmo antes de começar', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'set_rhythm', rhythm: 'short' }, T0))
    expect(room.state.rhythm).toBe('short')
    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    expect(room.state.phaseEndsAt).toBe(T0 + RHYTHMS.short.focusMs)
    expect(apply(room, ids.Ana, { type: 'set_rhythm', rhythm: 'long' }, T0 + 1).error).toBe(
      'wrong_phase',
    )
  })
})

describe('nome da sala', () => {
  it('a admin troca o nome em qualquer fase, e o endereço não muda', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'set_name', name: 'Time de design' }, T0))
    expect(room.state.name).toBe('Time de design')
    expect(room.state.slug).toBe('lontra-calma-k7m2xq')

    room = must(apply(room, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'set_name', name: 'Squad de pagamentos' }, T0 + 1000))
    expect(room.state.name).toBe('Squad de pagamentos')
    expect(room.state.phase).toBe('focus')
    expect(room.state.phaseEndsAt).toBe(T0 + FOCUS)
  })

  it('só quem decide sobre a sala troca o nome, mesmo com "todos controlam"', () => {
    const { record, ids } = fourPeople()
    expect(apply(record, ids.Bruno, { type: 'set_name', name: 'Sala do Bruno' }, T0).error).toBe('not_allowed')
    const open = must(apply(record, ids.Ana, { type: 'set_control', control: 'everyone' }, T0))
    expect(apply(open, ids.Bruno, { type: 'set_name', name: 'Sala do Bruno' }, T0).error).toBe('not_allowed')
    expect(open.state.name).toBe('Lontra Calma')

    // Com a admin fora, quem assumiu no lugar dela pode.
    const acting = disconnect(record, ids.Ana, T0 + 1000)
    expect(must(apply(acting, ids.Bruno, { type: 'set_name', name: 'Sala do Bruno' }, T0 + 2000)).state.name).toBe('Sala do Bruno')
  })

  it('limpa o nome como qualquer texto que vem de fora e corta no tamanho máximo', () => {
    const { record, ids } = fourPeople()
    const spaced = must(apply(record, ids.Ana, { type: 'set_name', name: '  Time \n de   design\u202e ' }, T0))
    expect(spaced.state.name).toBe('Time de design')
    const long = must(apply(record, ids.Ana, { type: 'set_name', name: 'x'.repeat(MAX_ROOM_NAME_LENGTH + 20) }, T0))
    expect(long.state.name).toBe('x'.repeat(MAX_ROOM_NAME_LENGTH))
  })

  it('nome vazio ou só de caracteres invisíveis é recusado, e a sala fica com o que tinha', () => {
    const { record, ids } = fourPeople()
    for (const name of ['', '   ', '\u200b\u202e']) {
      const result = apply(record, ids.Ana, { type: 'set_name', name }, T0)
      expect(result.error).toBe('invalid')
      expect(result.record.state.name).toBe('Lontra Calma')
    }
  })

  it('a sala nasce com o nome limpo e guarda o idioma de quem criou, fora do estado', () => {
    const room = createRoom({
      slug: 'time-de-design-k7m2xq',
      name: ' Time\tde design\u200b ',
      rhythm: 'long',
      ownerKey: 'key-ana',
      locale: 'es',
      now: T0,
    })
    expect(room.state.name).toBe('Time de design')
    expect(room.locale).toBe('es')
    expect(JSON.stringify(room.state)).not.toContain('locale')
    expect(newRoom().locale).toBeUndefined()
  })
})

describe('prazos', () => {
  it('avisa quando o próximo alarme precisa tocar', () => {
    const { record, ids } = fourPeople()
    expect(nextDeadline(record)).toBe(record.state.lastActiveAt + ROOM_TTL_MS)

    const started = must(apply(record, ids.Ana, { type: 'start' }, T0 + 10))
    expect(nextDeadline(started)).toBe(T0 + 10 + FOCUS)

    const dropped = disconnect(record, ids.Bruno, T0 + 500)
    expect(nextDeadline(dropped)).toBe(T0 + 500 + DISCONNECT_GRACE_MS)
  })

  it('a sala sem conta expira depois de 24 horas sem uso', () => {
    const { record, ids } = fourPeople()
    let room = record
    expect(isExpired(room, T0 + ROOM_TTL_MS * 2)).toBe(false)
    for (const id of Object.values(ids)) room = disconnect(room, id, T0 + 1000)
    expect(isExpired(room, room.state.lastActiveAt + ROOM_TTL_MS - 1)).toBe(false)
    expect(isExpired(room, room.state.lastActiveAt + ROOM_TTL_MS)).toBe(true)
  })
})

describe('texto que vem de fora', () => {
  it('junta espaços e corta no tamanho máximo', () => {
    expect(cleanText('  Revisar \n\t o   PR  ', 80)).toBe('Revisar o PR')
    expect(cleanText('abcdef', 3)).toBe('abc')
    expect(cleanText(42, 10)).toBe('')
  })

  it('tira controles e marcas invisíveis de direção do texto', () => {
    // U+202E inverte a ordem do que vem depois; U+200B e U+FEFF não ocupam espaço na tela.
    expect(cleanText('Ana\u202e odalrep', 24)).toBe('Ana odalrep')
    expect(cleanText('A\u200bn\ufeffa\u0000\u0007', 24)).toBe('Ana')
    expect(cleanText('\u200b\u202e\u2066', 24)).toBe('')
  })

  it('preserva acentos, emojis compostos e bandeiras', () => {
    expect(cleanText('Conceição 🚀', 24)).toBe('Conceição 🚀')
    // Família (juntador U+200D) e bandeira da Escócia (marcas U+E0067...).
    expect(cleanText('👨‍👩‍👧', 24)).toBe('👨‍👩‍👧')
    expect(cleanText('🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}', 24)).toBe(
      '🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}',
    )
  })

  it('apelido feito só de caracteres invisíveis não entra na sala', () => {
    const refused = join(newRoom(), { key: 'key-fantasma', name: '\u200b\u202e', color: 'blue' }, T0)
    expect(refused.memberId).toBeNull()
    expect(refused.rejected).toBe('invalid')
  })
})

describe('chaves com nome de coisa que todo objeto tem', () => {
  it('"__proto__" é recusada sem ocupar lugar na sala', () => {
    const record = newRoom()
    const refused = join(record, { key: '__proto__', name: 'Intrusa', color: 'blue' }, T0)
    expect(refused.memberId).toBeNull()
    expect(refused.rejected).toBe('invalid')
    expect(refused.record.state.members).toHaveLength(0)
  })

  it('"constructor" e parecidas viram uma pessoa comum, e ela é reconhecida na volta', () => {
    let record = newRoom()
    for (const key of ['constructor', 'toString', '__defineGetter__']) {
      const first = join(record, { key, name: key, color: 'blue' }, T0)
      expect(typeof first.memberId).toBe('string')
      const again = join(first.record, { key, name: key, color: 'blue' }, T0 + 1)
      expect(again.memberId).toBe(first.memberId)
      record = again.record
    }
    expect(record.state.members).toHaveLength(3)
    expect(new Set(record.state.members.map((member) => member.id)).size).toBe(3)
  })
})

describe('nota da sessão', () => {
  function ended() {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    room = must(apply(room, ids.Ana, { type: 'end' }, T0 + 5000))
    return { room, ids }
  }
  const bruno = (room: RoomRecord, id: string) => room.state.members.find((member) => member.id === id)

  it('só vale na tela final', () => {
    const { record, ids } = fourPeople()
    expect(apply(record, ids.Bruno, { type: 'rate', score: 4 }, T0).error).toBe('wrong_phase')
  })

  it('cada pessoa dá uma nota, que fica fora do estado da sala', () => {
    const { room, ids } = ended()
    const rated = must(apply(room, ids.Bruno, { type: 'rate', score: 2 }, T0 + 6000))
    expect(bruno(rated, ids.Bruno)?.feedback).toBe('rated')
    expect(rated.ratings?.[ids.Bruno]).toEqual({ score: 2, reasons: null })
    // O estado vai para todo mundo: nele está só que a pessoa respondeu, nunca a nota.
    expect(JSON.stringify(rated.state)).not.toContain('score')
    expect(apply(rated, ids.Bruno, { type: 'rate', score: 5 }, T0 + 7000).error).toBe('not_allowed')
  })

  it('recusa nota fora de 1 a 5', () => {
    const { room, ids } = ended()
    expect(apply(room, ids.Bruno, { type: 'rate', score: 0 as 1 }, T0 + 6000).error).toBe('invalid')
    expect(apply(room, ids.Bruno, { type: 'rate', score: 6 as 1 }, T0 + 6000).error).toBe('invalid')
  })

  it('o que pesou vem depois da nota, uma vez, e só entre as opções fixas', () => {
    const { room, ids } = ended()
    expect(apply(room, ids.Bruno, { type: 'rate_reasons', reasons: ['too_few'] }, T0 + 6000).error).toBe('not_allowed')
    const rated = must(apply(room, ids.Bruno, { type: 'rate', score: 3 }, T0 + 6000))
    expect(
      apply(rated, ids.Bruno, { type: 'rate_reasons', reasons: ['segredo' as 'too_few'] }, T0 + 7000).error,
    ).toBe('invalid')
    const done = must(apply(rated, ids.Bruno, { type: 'rate_reasons', reasons: ['too_long', 'clock_helped'] }, T0 + 7000))
    expect(bruno(done, ids.Bruno)?.feedback).toBe('done')
    expect(done.ratings?.[ids.Bruno]).toEqual({ score: 3, reasons: ['clock_helped', 'too_long'] })
    expect(apply(done, ids.Bruno, { type: 'rate_reasons', reasons: [] }, T0 + 8000).error).toBe('not_allowed')
  })

  it('pular termina a avaliação sem motivos', () => {
    const { room, ids } = ended()
    let done = must(apply(room, ids.Carla, { type: 'rate', score: 5 }, T0 + 6000))
    done = must(apply(done, ids.Carla, { type: 'rate_reasons', reasons: [] }, T0 + 7000))
    expect(done.ratings?.[ids.Carla]).toEqual({ score: 5, reasons: [] })
  })

  it('"mais uma rodada" abre uma avaliação nova', () => {
    const { room, ids } = ended()
    let next = must(apply(room, ids.Bruno, { type: 'rate', score: 4 }, T0 + 6000))
    next = must(apply(next, ids.Ana, { type: 'again' }, T0 + 7000))
    expect(bruno(next, ids.Bruno)?.feedback).toBeNull()
    expect(next.ratings).toEqual({})
  })

  it('quem sai leva a nota junto', () => {
    const { room, ids } = ended()
    let next = must(apply(room, ids.Bruno, { type: 'rate', score: 4 }, T0 + 6000))
    next = must(apply(next, ids.Bruno, { type: 'leave' }, T0 + 7000))
    expect(next.ratings?.[ids.Bruno]).toBeUndefined()
  })

  it('aceita sala guardada antes da avaliação existir', () => {
    const { room, ids } = ended()
    const old = structuredClone(room)
    delete old.ratings
    for (const member of old.state.members) delete member.feedback
    const rated = must(apply(old, ids.Bruno, { type: 'rate', score: 4 }, T0 + 6000))
    expect(rated.ratings?.[ids.Bruno]).toEqual({ score: 4, reasons: null })
  })
})

describe('próxima fase prevista pelo navegador', () => {
  it('é a mesma que o relógio da sala vira, do primeiro foco ao fim da sessão', () => {
    const { record: entered, ids } = fourPeople()
    let record = must(apply(entered, ids.Ana, { type: 'start' }, T0 + 10))
    const seen: string[] = []
    for (let guard = 0; guard < 20 && record.state.phaseEndsAt !== null; guard += 1) {
      const expected = phaseAfter(record.state)
      record = tick(record, record.state.phaseEndsAt).record
      expect({ phase: record.state.phase, cycle: record.state.cycle }).toEqual(expected)
      seen.push(`${record.state.phase}:${record.state.cycle}`)
    }
    expect(seen).toEqual(['break:1', 'focus:2', 'break:2', 'focus:3', 'break:3', 'focus:4', 'break:4', 'ended:4'])
  })

  it('não prevê nada fora de foco e pausa', () => {
    const { record } = fourPeople()
    expect(phaseAfter(record.state)).toBeNull()
  })
})
