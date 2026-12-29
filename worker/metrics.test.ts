import { describe, expect, it, vi } from 'vitest'
import { DISCONNECT_GRACE_MS, RHYTHMS } from '../shared/protocol.ts'
import { apply, createRoom, disconnect, join, tick, type RoomRecord } from '../shared/room.ts'
import { measure, sendMetrics, toBatch, withClock } from './metrics.ts'

const ANA = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const BRUNO = 'b1b2c3d4e5f60718293a4b5c6d7e8f91'
const T0 = 1_800_000_000_000

function room(): RoomRecord {
  return createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'long', ownerKey: ANA, now: T0 })
}

function enter(record: RoomRecord, key: string, name: string) {
  const result = join(record, { key, name, color: 'tomato' }, T0)
  if (result.memberId === null) throw new Error('não entrou')
  return { record: result.record, id: result.memberId }
}

/** Sala com Ana (dona) e Bruno, com o foco do ciclo 1 rodando. */
function focusing() {
  const ana = enter(room(), ANA, 'Ana')
  const bruno = enter(ana.record, BRUNO, 'Bruno')
  const withTask = apply(bruno.record, ana.id, { type: 'set_task', text: 'Revisar o PR secreto' }, T0).record
  const started = apply(withTask, ana.id, { type: 'start' }, T0).record
  return { lobby: withTask, started, ana: ana.id, bruno: bruno.id }
}

describe('o que a sala mede', () => {
  it('quem entra: a dona é marcada, e a contagem de pessoas acompanha', () => {
    const empty = room()
    const ana = enter(empty, ANA, 'Ana')
    expect(measure(empty, ana.record, 'event')).toEqual([
      { event: 'member_joined', key: ANA, properties: { rhythm: 'long', members: 1, phase: 'lobby', owner: true } },
    ])
    const bruno = enter(ana.record, BRUNO, 'Bruno')
    expect(measure(ana.record, bruno.record, 'event')).toEqual([
      { event: 'member_joined', key: BRUNO, properties: { rhythm: 'long', members: 2, phase: 'lobby', owner: false } },
    ])
  })

  it('começo do foco: um registro por pessoa presente', () => {
    const { lobby, started } = focusing()
    const metrics = measure(lobby, started, 'event')
    expect(metrics.map((metric) => [metric.event, metric.key, metric.properties.cycle, metric.properties.has_task])).toEqual([
      ['focus_started', ANA, 1, true],
      ['focus_started', BRUNO, 1, false],
    ])
  })

  it('foco que termina pelo relógio conta como ciclo feito, sem marca de pulado', () => {
    const { started } = focusing()
    const after = tick(started, T0 + RHYTHMS.long.focusMs).record
    const metrics = measure(started, after, 'clock')
    expect(metrics.map((metric) => metric.event)).toEqual(['cycle_completed', 'cycle_completed'])
    expect(metrics[0].properties).toMatchObject({ cycle: 1, skipped: false })
  })

  it('quem estava no foco, caiu e volta na pausa tem o ciclo contado na volta', () => {
    const { started, bruno } = focusing()
    // A conexão do Bruno cai (celular dormindo) e, passada a tolerância, ele sai da lista.
    const dropped = tick(disconnect(started, bruno, T0 + 60_000), T0 + 60_000 + DISCONNECT_GRACE_MS).record
    const after = tick(dropped, T0 + RHYTHMS.long.focusMs).record
    expect(measure(dropped, after, 'clock').map((metric) => [metric.event, metric.key])).toEqual([['cycle_completed', ANA]])

    const back = join(after, { key: BRUNO, name: 'Bruno', color: 'tomato' }, T0 + RHYTHMS.long.focusMs + 60_000)
    expect(measure(after, back.record, 'event')).toEqual([
      { event: 'member_joined', key: BRUNO, properties: { rhythm: 'long', members: 2, phase: 'break', owner: false } },
      {
        event: 'cycle_completed',
        key: BRUNO,
        properties: { rhythm: 'long', members: 2, cycle: 1, skipped: false, on_return: true },
      },
    ])
  })

  it('quem caiu nos últimos instantes do foco colhe na hora, e o ciclo é contado uma vez só', () => {
    const { started, bruno } = focusing()
    const end = T0 + RHYTHMS.long.focusMs
    const dropped = disconnect(started, bruno, end - 60_000)
    const after = tick(dropped, end).record
    expect(measure(dropped, after, 'clock').map((metric) => [metric.event, metric.key, metric.properties.offline])).toEqual([
      ['cycle_completed', ANA, undefined],
      ['cycle_completed', BRUNO, true],
    ])

    // Passada a tolerância ele sai da lista; na volta, só a entrada é registrada.
    const gone = tick(after, end - 60_000 + DISCONNECT_GRACE_MS).record
    const back = join(gone, { key: BRUNO, name: 'Bruno', color: 'tomato' }, end + 120_000)
    expect(measure(gone, back.record, 'event').map((metric) => metric.event)).toEqual(['member_joined'])
  })

  it('pular para a pausa conta como ciclo, marcado como pulado', () => {
    const { started, ana } = focusing()
    const skipped = apply(started, ana, { type: 'skip' }, T0 + 60_000).record
    expect(measure(started, skipped, 'event').map((metric) => [metric.event, metric.properties.skipped])).toEqual([
      ['cycle_completed', true],
      ['cycle_completed', true],
    ])
  })

  it('encerrar no meio do foco registra o fim da sessão, não um ciclo feito', () => {
    const { started, ana } = focusing()
    const ended = apply(started, ana, { type: 'end' }, T0 + 10 * 60_000).record
    const metrics = measure(started, ended, 'event')
    expect(metrics.map((metric) => metric.event)).toEqual(['session_ended', 'session_ended'])
    expect(metrics[0].properties).toMatchObject({ focused_minutes: 10, by_clock: false })
  })

  it('na pausa: mensagem de chat e resposta de como foi o foco, sem o texto', () => {
    const { started, bruno } = focusing()
    const pause = tick(started, T0 + RHYTHMS.long.focusMs).record
    const at = T0 + RHYTHMS.long.focusMs + 1000
    const chatted = apply(pause, bruno, { type: 'chat', text: 'segredo do grupo' }, at).record
    const chat = measure(pause, chatted, 'event')
    expect(chat).toEqual([{ event: 'chat_message_sent', key: BRUNO, properties: { rhythm: 'long', members: 2 } }])

    const answered = apply(chatted, bruno, { type: 'checkin', result: 'distracted' }, at).record
    expect(measure(chatted, answered, 'event')).toEqual([
      { event: 'checkin_answered', key: BRUNO, properties: { rhythm: 'long', members: 2, result: 'distracted' } },
    ])
  })

  it('na tela final: a nota e o que pesou, cada um no seu evento', () => {
    const { started, ana, bruno } = focusing()
    const ended = apply(started, ana, { type: 'end' }, T0 + 1000).record
    const rated = apply(ended, bruno, { type: 'rate', score: 4 }, T0 + 2000).record
    expect(measure(ended, rated, 'event')).toEqual([
      {
        event: 'session_rated',
        key: BRUNO,
        properties: { rhythm: 'long', members: 2, score: 4, cycle: 1, focused_minutes: 0 },
      },
    ])
    const explained = apply(rated, bruno, { type: 'rate_reasons', reasons: ['too_short', 'chat_helped'] }, T0 + 3000).record
    expect(measure(rated, explained, 'event')).toEqual([
      {
        event: 'session_feedback',
        key: BRUNO,
        properties: {
          rhythm: 'long',
          members: 2,
          score: 4,
          reason_clock_helped: false,
          reason_chat_helped: true,
          reason_chat_distracted: false,
          reason_too_few: false,
          reason_too_short: true,
          reason_too_long: false,
        },
      },
    ])
  })

  it('pular o que pesou não gera evento', () => {
    const { started, ana } = focusing()
    const ended = apply(started, ana, { type: 'end' }, T0 + 1000).record
    const rated = apply(ended, ana, { type: 'rate', score: 2 }, T0 + 2000).record
    const skipped = apply(rated, ana, { type: 'rate_reasons', reasons: [] }, T0 + 3000).record
    expect(measure(rated, skipped, 'event')).toEqual([])
  })

  it('sem mudança, nada a medir', () => {
    const { started } = focusing()
    expect(measure(started, started, 'clock')).toEqual([])
    expect(measure(started, tick(started, T0 + 1000).record, 'clock')).toEqual([])
  })
})

describe('o que sai para o PostHog', () => {
  const metrics = () => {
    const { lobby, started } = focusing()
    return measure(lobby, started, 'event')
  }

  it('não leva chave, endereço, nome da sala, apelido nem texto de ninguém', async () => {
    const body = JSON.stringify(await toBatch('phc_teste', 'id-interno-da-sala', metrics(), T0))
    for (const secret of [ANA, BRUNO, 'lontra', 'Lontra', 'k7m2xq', 'Ana', 'Bruno', 'Revisar', 'id-interno-da-sala']) {
      expect(body).not.toContain(secret)
    }
  })

  it('cada pessoa vira um código estável, diferente do das outras, e sem perfil no PostHog', async () => {
    const first = await toBatch('phc_teste', 'sala', metrics(), T0)
    const again = await toBatch('phc_teste', 'sala', metrics(), T0 + 5000)
    const ids = first.batch.map((item) => item.properties.distinct_id)
    expect(ids[0]).toMatch(/^u_[0-9a-f]{32}$/)
    expect(ids[0]).not.toBe(ids[1])
    expect(again.batch.map((item) => item.properties.distinct_id)).toEqual(ids)
    expect(first.batch[0].properties).toMatchObject({ $lib: 'pairmodoro', $process_person_profile: false, $geoip_disable: true })
    expect(first.batch[0].timestamp).toBe(new Date(T0).toISOString())
  })

  it('o código da sala depende do segredo do projeto', async () => {
    const one = await toBatch('phc_um', 'sala', metrics(), T0)
    const other = await toBatch('phc_outro', 'sala', metrics(), T0)
    expect(one.batch[0].properties.room).toMatch(/^r_[0-9a-f]{16}$/)
    expect(one.batch[0].properties.room).not.toBe(other.batch[0].properties.room)
  })

  it('o teste de ponta a ponta fica de fora da medição', async () => {
    const body = await toBatch('phc_teste', 'sala', [{ event: 'room_created', key: 'smoke-1234567890abcdef', properties: {} }], T0)
    expect(body.batch).toEqual([])
  })
})

describe('o envio', () => {
  const env = (key?: string) => ({ POSTHOG_HOST: 'https://eu.i.posthog.com', POSTHOG_KEY: key }) as unknown as Env
  const one = [{ event: 'room_created', key: ANA, properties: { rhythm: 'long' } }]

  it('sem a chave do projeto, não chama ninguém', async () => {
    const send = vi.fn()
    await sendMetrics(env(), 'sala', one, T0, send)
    await sendMetrics(env(''), 'sala', one, T0, send)
    expect(send).not.toHaveBeenCalled()
  })

  it('com a chave, manda um lote para o endereço fixo do PostHog', async () => {
    const send = vi.fn(async () => new Response('{}', { status: 200 }))
    await sendMetrics(env('phc_teste'), 'sala', one, T0, send as unknown as typeof fetch)
    expect(send).toHaveBeenCalledTimes(1)
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://eu.i.posthog.com/batch/')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toMatchObject({ api_key: 'phc_teste', batch: [{ event: 'room_created' }] })
  })

  it('só com tráfego de teste, não manda lote vazio', async () => {
    const send = vi.fn()
    await sendMetrics(env('phc_teste'), 'sala', [{ event: 'room_created', key: 'smoke-abc', properties: {} }], T0, send)
    expect(send).not.toHaveBeenCalled()
  })

  it('falha de rede ou recusa do PostHog não vira erro para a sala', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const down = vi.fn(async () => {
      throw new TypeError('rede fora')
    })
    await expect(sendMetrics(env('phc_teste'), 'sala', one, T0, down as unknown as typeof fetch)).resolves.toBeUndefined()
    const refused = vi.fn(async () => new Response('no', { status: 400 }))
    await expect(sendMetrics(env('phc_teste'), 'sala', one, T0, refused as unknown as typeof fetch)).resolves.toBeUndefined()
    vi.restoreAllMocks()
  })
})

describe('relógio de quem está na sala', () => {
  function completed() {
    const { started, ana, bruno } = focusing()
    const after = tick(started, T0 + RHYTHMS.long.focusMs).record
    return { metrics: measure(started, after, 'clock'), record: after, ana, bruno }
  }

  it('cada ciclo feito leva a ida e volta e o atraso da pessoa, e a sala ganha a diferença entre elas', () => {
    const { metrics, record, ana, bruno } = completed()
    const clocks = new Map([
      [ana, { rtt: 40.4, lag: 22.6 }],
      [bruno, { rtt: 310, lag: 190 }],
    ])
    const out = withClock(metrics, record, clocks)
    expect(out.map((metric) => [metric.event, metric.properties.clock_rtt_ms, metric.properties.clock_lag_ms])).toEqual([
      ['cycle_completed', 40, 23],
      ['cycle_completed', 310, 190],
      ['clock_checked', undefined, undefined],
    ])
    expect(out[2]).toEqual({
      event: 'clock_checked',
      key: ANA,
      properties: {
        rhythm: 'long',
        members: 2,
        cycle: 1,
        skipped: false,
        reporting: 2,
        rtt_max_ms: 310,
        margin_max_ms: 155,
        lag_max_ms: 190,
        lag_spread_ms: 167,
      },
    })
  })

  it('com uma pessoa só, ou sem atraso medido, não há diferença a dar', () => {
    const { metrics, record, ana } = completed()
    const one = withClock(metrics, record, new Map([[ana, { rtt: 80, lag: 30 }]]))
    expect(one.at(-1)?.properties).toMatchObject({ reporting: 1, lag_max_ms: 30 })
    expect(one.at(-1)?.properties).not.toHaveProperty('lag_spread_ms')

    const noLag = withClock(metrics, record, new Map([[ana, { rtt: 80 }]]))
    expect(noLag[0].properties).not.toHaveProperty('clock_lag_ms')
    expect(noLag.at(-1)?.properties).not.toHaveProperty('lag_max_ms')
  })

  it('sem relato de ninguém, nada muda', () => {
    const { metrics, record } = completed()
    expect(withClock(metrics, record, new Map())).toEqual(metrics)
  })

  it('só o fim do foco leva o relógio', () => {
    const { lobby, started, ana } = focusing()
    const metrics = measure(lobby, started, 'event')
    expect(withClock(metrics, started, new Map([[ana, { rtt: 80, lag: 30 }]]))).toEqual(metrics)
  })

  it('o relógio vai ao PostHog junto com o resto, sem nada que identifique a rede', async () => {
    const { metrics, record, ana, bruno } = completed()
    const out = withClock(metrics, record, new Map([[ana, { rtt: 40, lag: 20 }], [bruno, { rtt: 300, lag: 180 }]]))
    const body = await toBatch('phc_test', 'room-id', out, T0)
    const checked = body.batch.find((item) => item.event === 'clock_checked')
    expect(checked?.properties).toMatchObject({ lag_spread_ms: 160, $geoip_disable: true })
    expect(JSON.stringify(body)).not.toMatch(/lontra|Ana|Bruno/)
  })
})
