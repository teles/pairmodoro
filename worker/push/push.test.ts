import { describe, expect, it, vi } from 'vitest'
import { DISCONNECT_GRACE_MS, RHYTHMS } from '../../shared/protocol.ts'
import { apply, createRoom, disconnect, join, tick, type RoomRecord } from '../../shared/room.ts'
import type { IntegrationHost } from '../integrations.ts'
import { phaseNotice, pushIntegration } from './room.ts'
import { parseReminderInput, reminderUrl } from './reminder-input.ts'
import { pushRoute } from './routes.ts'
import { localDay, nextOccurrence, retryAt } from './schedule.ts'
import { generateVapidKeys } from './webpush.ts'

const T0 = Date.UTC(2026, 11, 19, 15, 0)
const KEY_ANA = 'key-ana-0000000000'
const KEY_BRUNO = 'key-bruno-00000000'

function base64url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Uma inscrição com chaves de verdade, como o navegador entrega. */
async function browserTarget(endpoint = 'https://fcm.googleapis.com/fcm/send/abc123') {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey)
  return { endpoint, keys: { p256dh: base64url(raw), auth: base64url(crypto.getRandomValues(new Uint8Array(16)).buffer) } }
}

function room(): { record: RoomRecord; ana: string; bruno: string } {
  let record = createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'long', ownerKey: KEY_ANA, now: T0 })
  const first = join(record, { key: KEY_ANA, name: 'Ana', color: 'tomato' }, T0)
  record = first.record
  const second = join(record, { key: KEY_BRUNO, name: 'Bruno', color: 'blue' }, T0)
  if (!first.memberId || !second.memberId) throw new Error('entrada recusada')
  return { record: second.record, ana: first.memberId, bruno: second.memberId }
}

async function setup() {
  const stored = new Map<string, unknown>()
  const work: Promise<unknown>[] = []
  const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 201 }))
  const vapid = await generateVapidKeys()
  const host: IntegrationHost = {
    env: { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey } as unknown as Env,
    storage: {
      get: (key: string) => stored.get(key),
      put: (key: string, value: unknown) => void stored.set(key, value),
      delete: (key: string) => stored.delete(key),
    } as unknown as SyncKvStorage,
    background: (promise) => void work.push(promise),
  }
  const push = pushIntegration(host, fetcher)
  const sent = async () => {
    await Promise.all(work.splice(0))
    const urls = fetcher.mock.calls.map(([url]) => String(url))
    fetcher.mockClear()
    return urls
  }
  return { push, stored, fetcher, sent }
}

describe('aviso de fase com a página fechada', () => {
  it('diz o que mudou: começo de foco, pausa, pausa final e fim', () => {
    const { record, ana } = room()
    const focus = apply(record, ana, { type: 'start' }, T0).record
    expect(phaseNotice(record, focus)).toEqual({ kind: 'focus', cycle: 1, cycles: 4 })
    const pause = apply(focus, ana, { type: 'skip' }, T0 + 1000).record
    expect(phaseNotice(focus, pause)).toEqual({ kind: 'break', restMs: 5 * 60_000 })
    const ended = apply(pause, ana, { type: 'end' }, T0 + 2000).record
    expect(phaseNotice(pause, ended)).toEqual({ kind: 'ended' })
    expect(phaseNotice(focus, apply(focus, ana, { type: 'pause' }, T0 + 500).record)).toBeNull()
  })

  it('só a própria pessoa pede aviso por ela', async () => {
    const { push } = await setup()
    const { record, bruno } = room()
    const target = await browserTarget()
    expect(await push.request({ action: 'subscribe', key: KEY_ANA, memberId: bruno, target, locale: 'pt-BR' }, record)).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await push.request({ action: 'subscribe', key: KEY_BRUNO, memberId: bruno, target: { endpoint: 'https://evil.example/x', keys: target.keys }, locale: 'pt-BR' }, record)).toEqual({ ok: false, error: 'invalid' })
    expect(await push.request({ action: 'subscribe', key: KEY_BRUNO, memberId: bruno, target, locale: 'pt-BR' }, record)).toEqual({ ok: true })
    expect(await push.request({ action: 'subscribe', key: KEY_BRUNO, memberId: bruno, target, locale: 'pt-BR' }, null)).toEqual({ ok: false, error: 'not_found' })
  })

  it('avisa quem fechou a aba, e não quem está com a sala aberta', async () => {
    const { push, sent } = await setup()
    const { record, ana, bruno } = room()
    await push.request({ action: 'subscribe', key: KEY_ANA, memberId: ana, target: await browserTarget('https://fcm.googleapis.com/fcm/send/ana'), locale: 'pt-BR' }, record)
    await push.request({ action: 'subscribe', key: KEY_BRUNO, memberId: bruno, target: await browserTarget('https://web.push.apple.com/bruno'), locale: 'en' }, record)

    const away = disconnect(record, bruno, T0 + 1000)
    const focus = apply(away, ana, { type: 'start' }, T0 + 2000).record
    push.changed(away, focus, T0 + 2000)
    expect(await sent()).toEqual(['https://web.push.apple.com/bruno'])
  })

  it('sozinha, com o celular dormindo: o aviso do fim do foco sai mesmo sem ninguém conectado', async () => {
    const { push, sent } = await setup()
    const created = createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'short', ownerKey: KEY_ANA, now: T0 })
    const joined = join(created, { key: KEY_ANA, name: 'Ana', color: 'tomato' }, T0)
    const ana = joined.memberId
    if (!ana) throw new Error('entrada recusada')
    await push.request({ action: 'subscribe', key: KEY_ANA, memberId: ana, target: await browserTarget('https://fcm.googleapis.com/fcm/send/ana'), locale: 'pt-BR' }, joined.record)

    // A conexão cai e, passada a tolerância, ela sai da lista: a inscrição continua valendo.
    const focus = apply(joined.record, ana, { type: 'start' }, T0).record
    const dropped = disconnect(focus, ana, T0 + 60_000)
    push.changed(focus, dropped, T0 + 60_000)
    const asleep = tick(dropped, T0 + 60_000 + DISCONNECT_GRACE_MS).record
    expect(asleep.state.members).toEqual([])
    push.changed(dropped, asleep, T0 + 60_000 + DISCONNECT_GRACE_MS)
    expect(await sent()).toEqual([])

    const ended = tick(asleep, T0 + RHYTHMS.short.focusMs).record
    expect(ended.state.phase).toBe('break')
    push.changed(asleep, ended, T0 + RHYTHMS.short.focusMs)
    expect(await sent()).toEqual(['https://fcm.googleapis.com/fcm/send/ana'])
  })

  it('para de avisar quem saiu pelo botão, e zera tudo no fim da sessão', async () => {
    const { push, stored, sent } = await setup()
    const { record, ana, bruno } = room()
    await push.request({ action: 'subscribe', key: KEY_BRUNO, memberId: bruno, target: await browserTarget(), locale: 'pt-BR' }, record)
    const kicked = apply(record, ana, { type: 'kick', memberId: bruno }, T0 + 1000).record
    push.changed(record, kicked, T0 + 1000)
    expect(stored.has('push')).toBe(false)

    await push.request({ action: 'subscribe', key: KEY_ANA, memberId: ana, target: await browserTarget(), locale: 'pt-BR' }, record)
    const anaAway = disconnect(record, ana, T0 + 2000)
    const ended = apply(apply(anaAway, bruno, { type: 'start' }, T0 + 3000).record, bruno, { type: 'end' }, T0 + 4000).record
    push.changed(anaAway, ended, T0 + 4000)
    expect(await sent()).toHaveLength(1)
    expect(stored.has('push')).toBe(false)
  })

  it('apaga a inscrição que o serviço de push dá como morta', async () => {
    const { push, stored, fetcher, sent } = await setup()
    fetcher.mockResolvedValue(new Response(null, { status: 410 }))
    const { record, ana, bruno } = room()
    await push.request({ action: 'subscribe', key: KEY_BRUNO, memberId: bruno, target: await browserTarget(), locale: 'pt-BR' }, record)
    const away = disconnect(record, bruno, T0 + 1000)
    push.changed(away, apply(away, ana, { type: 'start' }, T0 + 2000).record, T0 + 2000)
    await sent()
    expect(stored.has('push')).toBe(false)
  })
})

describe('horário dos lembretes', () => {
  it('acha a próxima vez no fuso da pessoa', () => {
    // 15h UTC = 12h em São Paulo: 21h de hoje ainda vem; 9h, só amanhã.
    expect(new Date(nextOccurrence(T0, '21:00', 'America/Sao_Paulo')).toISOString()).toBe('2026-12-20T00:00:00.000Z')
    expect(new Date(nextOccurrence(T0, '09:00', 'America/Sao_Paulo')).toISOString()).toBe('2026-12-20T12:00:00.000Z')
    expect(localDay(Date.UTC(2026, 11, 20, 2, 0), 'America/Sao_Paulo')).toBe('2026-12-19')
  })

  it('acompanha a troca de horário de verão', () => {
    // Nova York adianta o relógio em 8/3/2026: 9h passa de 14h UTC para 13h UTC.
    expect(new Date(nextOccurrence(Date.UTC(2026, 2, 7, 15, 0), '09:00', 'America/New_York')).toISOString()).toBe(
      '2026-03-08T13:00:00.000Z',
    )
    expect(new Date(nextOccurrence(Date.UTC(2026, 2, 6, 15, 0), '09:00', 'America/New_York')).toISOString()).toBe(
      '2026-03-07T14:00:00.000Z',
    )
  })
})

describe('dias da semana dos lembretes', () => {
  // T0 é sábado, 19/12/2026, 12h em São Paulo.
  const at = (time: string, days?: number[]) => new Date(nextOccurrence(T0, time, 'America/Sao_Paulo', days)).toISOString()

  it('pula para o próximo dia marcado, no fuso da pessoa', () => {
    // Só dias úteis: sábado às 21h vira segunda às 21h (meia-noite de terça em UTC).
    expect(at('21:00', [1, 2, 3, 4, 5])).toBe('2026-12-22T00:00:00.000Z')
    // Sábado marcado e a hora ainda não passou: hoje mesmo.
    expect(at('21:00', [6])).toBe('2026-12-20T00:00:00.000Z')
    // Sábado marcado, mas 9h já passou: o próximo sábado.
    expect(at('09:00', [6])).toBe('2026-12-26T12:00:00.000Z')
    // Domingo às 9h.
    expect(at('09:00', [0])).toBe('2026-12-20T12:00:00.000Z')
  })

  it('sem dias, segue lembrando todo dia', () => {
    expect(at('09:00')).toBe(at('09:00', [0, 1, 2, 3, 4, 5, 6]))
  })

  it('o dia da semana é o do fuso da pessoa, não o de UTC', () => {
    // Sexta, 18/12, 22h em São Paulo já é sábado em UTC. Lembrete às 23h só às sextas: ainda hoje.
    const friday = Date.UTC(2026, 11, 19, 1, 0)
    expect(new Date(nextOccurrence(friday, '23:00', 'America/Sao_Paulo', [5])).toISOString()).toBe('2026-12-19T02:00:00.000Z')
  })
})

describe('tentar de novo um lembrete que falhou', () => {
  // T0 é 12h em São Paulo: há folga até a meia-noite.
  it('reenvia em alguns minutos, no mesmo dia', () => {
    const next = retryAt(T0, 0, 'America/Sao_Paulo')
    expect(next).not.toBeNull()
    expect(next).toBeGreaterThan(T0)
    expect(localDay(next as number, 'America/Sao_Paulo')).toBe(localDay(T0, 'America/Sao_Paulo'))
  })

  it('desiste depois de algumas tentativas, sem laço infinito', () => {
    expect(retryAt(T0, 3, 'America/Sao_Paulo')).toBeNull()
  })

  it('não insiste depois que o dia da pessoa virou', () => {
    // 23h58 em São Paulo (02h58 UTC do dia seguinte): a próxima tentativa já cairia amanhã.
    const lateNight = Date.UTC(2026, 11, 20, 2, 58)
    expect(retryAt(lateNight, 0, 'America/Sao_Paulo')).toBeNull()
  })
})

describe('entrada do lembrete', () => {
  const base = async () => ({ target: await browserTarget(), time: '21:00', timeZone: 'America/Sao_Paulo', name: 'Leitura', locale: 'pt-BR' })

  it('guarda o hábito e os dias, em ordem', async () => {
    const input = parseReminderInput({ ...(await base()), habit: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', days: [5, 1, 3] })
    expect(input?.habit).toBe('1b4e28ba-2fa1-11d2-883f-0016d3cca427')
    expect(input?.days).toEqual([1, 3, 5])
  })

  it('aceita o lembrete antigo, sem hábito nem dias', async () => {
    const input = parseReminderInput(await base())
    expect(input).not.toBeNull()
    expect(input && 'habit' in input).toBe(false)
    expect(input && 'days' in input).toBe(false)
  })

  it('recusa dias vazios, repetidos ou fora da semana, e hábito com caractere estranho', async () => {
    for (const wrong of [{ days: [] }, { days: [1, 1] }, { days: [7] }, { days: [1.5] }, { days: 'seg' }, { habit: '../admin' }, { habit: '' }, { habit: 12 }]) {
      expect(parseReminderInput({ ...(await base()), ...wrong })).toBeNull()
    }
  })

  it('o clique no aviso abre a sala do hábito, ou a página inicial nos lembretes antigos', () => {
    expect(reminderUrl('1b4e28ba-2fa1-11d2-883f-0016d3cca427')).toBe('/h/1b4e28ba-2fa1-11d2-883f-0016d3cca427')
    expect(reminderUrl(undefined)).toBe('/')
  })
})

describe('rotas de push', () => {
  const env = (keys: boolean) =>
    ({ ...(keys ? { VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' } : {}), LOOKUP_LIMITER: { limit: async () => ({ success: true }) }, CREATE_LIMITER: { limit: async () => ({ success: true }) } }) as unknown as Env

  it('sem as chaves, tudo responde 404', async () => {
    const response = await pushRoute(new Request('https://pairmodoro.com/api/push/key'), env(false), '/api/push/key')
    expect(response?.status).toBe(404)
  })

  it('entrega a chave pública e recusa pedido de outro site', async () => {
    const key = await pushRoute(new Request('https://pairmodoro.com/api/push/key'), env(true), '/api/push/key')
    expect(await key?.json()).toEqual({ publicKey: 'pub' })
    const cross = await pushRoute(
      new Request('https://pairmodoro.com/api/reminders', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' }),
      env(true),
      '/api/reminders',
    )
    expect(cross?.status).toBe(403)
  })

  it('recusa lembrete com horário, fuso ou inscrição inválidos', async () => {
    const target = await browserTarget()
    const post = (body: unknown) =>
      pushRoute(
        new Request('https://pairmodoro.com/api/reminders', { method: 'POST', headers: { origin: 'https://pairmodoro.com', 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        env(true),
        '/api/reminders',
      )
    const valid = { target, time: '21:00', timeZone: 'America/Sao_Paulo', name: 'Leitura', locale: 'pt-BR' }
    for (const wrong of [{ time: '25:00' }, { timeZone: 'Marte/Olimpo' }, { name: '' }, { locale: 'fr' }, { target: { ...target, endpoint: 'http://fcm.googleapis.com/x' } }]) {
      expect((await post({ ...valid, ...wrong }))?.status).toBe(400)
    }
  })

  it('deixa passar o que não é de push', async () => {
    expect(await pushRoute(new Request('https://pairmodoro.com/api/rooms'), env(true), '/api/rooms')).toBeNull()
  })
})
