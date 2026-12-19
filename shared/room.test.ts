import { describe, expect, it } from 'vitest'
import {
  DISCONNECT_GRACE_MS,
  EXTEND_MS,
  MAX_MEMBERS,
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
  isExpired,
  join,
  nextDeadline,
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

  it('volta para o começo se a fase termina com a sala vazia', () => {
    const { record, ids } = fourPeople()
    let room = must(apply(record, ids.Ana, { type: 'start' }, T0))
    for (const id of Object.values(ids)) room = disconnect(room, id, T0 + 1000)
    room = tick(room, T0 + FOCUS).record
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
