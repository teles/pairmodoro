import { describe, expect, it, vi } from 'vitest'
import { RHYTHMS, WARNING_MS } from '../../shared/protocol.ts'
import { apply, createRoom, disconnect, join, tick, type RoomRecord } from '../../shared/room.ts'
import { Integrations, type IntegrationHost } from '../integrations.ts'
import { isFromSlack, toNameLocale } from './api.ts'
import { slackIntegration } from './integration.ts'
import manifest from './manifest.json'
import { COMMANDS_PATH, INTERACTIONS_PATH, slackRoute } from './routes.ts'
import {
  directMessage,
  markWarned,
  SHORTCUT_CALLBACK,
  newRoomModal,
  nextProgressAt,
  noticeFor,
  peopleLine,
  progressSteps,
  roomMessage,
  statusLine,
  warningAt,
  type SlackLink,
} from './views.ts'

const SECRET = 'segredo-de-assinatura'
const T0 = 1_800_000_000_000
const ANA = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const MINUTE = 60_000

function room(goal = ''): RoomRecord {
  const record = createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'long', ownerKey: ANA, now: T0, goal })
  const result = join(record, { key: ANA, name: 'Ana', color: 'tomato' }, T0)
  return result.record
}
const anaId = (record: RoomRecord) => record.state.members[0].id

const link = (extra: Partial<SlackLink> = {}): SlackLink => ({
  team: 'T1',
  channel: 'C123',
  ts: '1.2',
  locale: 'pt-BR',
  origin: 'https://pairmodoro.com',
  createdBy: 'U1',
  subscribers: [],
  sent: '',
  warned: null,
  ...extra,
})

async function sign(body: string, timestamp: number, secret = SECRET): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`v0:${timestamp}:${body}`))
  return `v0=${Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

describe('assinatura do Slack', () => {
  const now = T0
  const timestamp = Math.floor(now / 1000)

  it('aceita o corpo assinado com o segredo', async () => {
    const headers = new Headers({ 'x-slack-request-timestamp': String(timestamp), 'x-slack-signature': await sign('a=1', timestamp) })
    expect(await isFromSlack(SECRET, headers, 'a=1', now)).toBe(true)
  })

  it('recusa corpo trocado, outro segredo e pedido velho', async () => {
    const signed = await sign('a=1', timestamp)
    const headers = new Headers({ 'x-slack-request-timestamp': String(timestamp), 'x-slack-signature': signed })
    expect(await isFromSlack(SECRET, headers, 'a=2', now)).toBe(false)
    expect(await isFromSlack('outro', headers, 'a=1', now)).toBe(false)
    expect(await isFromSlack(SECRET, headers, 'a=1', now + 6 * 60_000)).toBe(false)
    expect(await isFromSlack(SECRET, new Headers(), 'a=1', now)).toBe(false)
  })
})

describe('formulário de nova sala', () => {
  it('oferece as sessões do site, e a demo só quando o servidor libera', () => {
    const values = (modal: ReturnType<typeof newRoomModal>) =>
      (modal.blocks[0].element as { options: { value: string }[] }).options.map((option) => option.value)
    expect(values(newRoomModal('pt-BR', { demo: false, goal: '' }))).toEqual(['short', 'long'])
    expect(values(newRoomModal('pt-BR', { demo: true, goal: '' }))).toEqual(['short', 'long', 'demo'])
  })

  it('traz a meta digitada depois do comando e o canal atual marcado', () => {
    const modal = newRoomModal('en', { demo: false, goal: '  revisar PRs  ' })
    expect(modal.title.text).toBe('New focus room')
    expect((modal.blocks[1].element as { initial_value?: string }).initial_value).toBe('revisar PRs')
    expect(modal.blocks[2].element).toMatchObject({ type: 'conversations_select', default_to_current_conversation: true })
    expect(JSON.parse(modal.private_metadata)).toEqual({ locale: 'en' })
  })

  it('mostra a duração como na página inicial', () => {
    const labels = (newRoomModal('pt-BR', { demo: false, goal: '' }).blocks[0].element as { options: { text: { text: string } }[] })
      .options.map((option) => option.text.text)
    expect(labels).toEqual(['Curta · 30 min', 'Longa · 2h10'])
  })
})

describe('mensagem da sala no canal', () => {
  it('escapa a meta: ninguém chama o canal inteiro pela meta da sala', () => {
    const message = roomMessage(room('<!channel> revisar & testar').state, link(), T0)
    const text = JSON.stringify(message.blocks)
    expect(text).toContain('&lt;!channel&gt; revisar &amp; testar')
    expect(text).not.toContain('<!channel>')
  })

  it('escapa o nome da sala, que a admin pode trocar: nos blocos e no texto de reserva', () => {
    const renamed = room()
    renamed.state.name = '<!channel> & <https://exemplo.com|clique>'
    const message = roomMessage(renamed.state, link(), T0)
    const all = JSON.stringify(message)
    expect(message.text).toBe('Sala &lt;!channel&gt; &amp; &lt;https://exemplo.com|clique&gt; no Pairmodoro')
    expect(all).not.toContain('<!channel>')
    expect(all).not.toContain('<https://exemplo.com')
  })

  it('tem o botão de entrar com o endereço da sala e o de avisos', () => {
    const message = roomMessage(room().state, link({ origin: 'https://exemplo.trycloudflare.com' }), T0)
    const actions = message.blocks[2] as { elements: { action_id: string; url?: string; value?: string }[] }
    expect(actions.elements[0]).toMatchObject({ action_id: 'join', url: 'https://exemplo.trycloudflare.com/r/lontra-calma-k7m2xq' })
    expect(actions.elements[1]).toMatchObject({ action_id: 'notify', value: 'lontra-calma-k7m2xq' })
  })

  it('sala expirada perde os botões', () => {
    const message = roomMessage(room().state, link(), T0, { expired: true })
    expect(message.blocks).toHaveLength(2)
    expect(JSON.stringify(message.blocks)).toContain('Sala expirada')
  })

  it('mostra quem está na sala pelo apelido, sem quem caiu', () => {
    let record = room()
    for (const [key, name] of [['b1b2c3d4e5f60718293a4b5c6d7e8f91', 'Bruno'], ['c1b2c3d4e5f60718293a4b5c6d7e8f92', '<!here> Carla']]) {
      record = join(record, { key, name, color: 'blue' }, T0).record
    }
    expect(peopleLine(record.state, 'pt-BR')).toBe('👥 Na sala: *Ana*, *Bruno* e *&lt;!here&gt; Carla*')
    expect(peopleLine(record.state, 'en')).toBe('👥 In the room: *Ana*, *Bruno*, and *&lt;!here&gt; Carla*')
    const bruno = record.state.members[1].id
    record = disconnect(record, bruno, T0 + 1000)
    expect(peopleLine(record.state, 'es')).toBe('👥 En la sala: *Ana* y *&lt;!here&gt; Carla*')
    const empty = createRoom({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma', rhythm: 'long', ownerKey: ANA, now: T0 })
    expect(peopleLine(empty.state, 'pt-BR')).toBe('👥 Ninguém na sala ainda')
    expect(JSON.stringify(roomMessage(record.state, link(), T0).blocks)).toContain('👥 Na sala: *Ana* e')
  })

  it('a linha de situação acompanha a fase, com a barra e a hora no fuso de cada um', () => {
    let record = room('Fechar o checkout')
    expect(statusLine(record.state, 'pt-BR', T0)).toBe('⏳ Esperando começar')
    record = apply(record, anaId(record), { type: 'start' }, T0).record
    const focusEnd = Math.floor((T0 + RHYTHMS.long.focusMs) / 1000)
    expect(statusLine(record.state, 'pt-BR', T0)).toMatch(
      new RegExp(`^🍅 Em foco · ciclo 1 de 4 · ▱▱▱▱▱ · até <!date\\^${focusEnd}\\^\\{time\\}\\|.+>$`),
    )
    expect(statusLine(record.state, 'pt-BR', T0 + 11 * MINUTE)).toContain(' · ▰▰▱▱▱ · ')
    const paused = apply(record, anaId(record), { type: 'pause' }, T0 + 12 * MINUTE).record
    expect(statusLine(paused.state, 'en', T0 + 40 * MINUTE)).toBe('⏸️ Focus paused · cycle 1 of 4 · ▰▰▱▱▱')
    record = tick(record, T0 + RHYTHMS.long.focusMs).record
    expect(statusLine(record.state, 'es', T0 + RHYTHMS.long.focusMs)).toMatch(/^☕ Pausa · ▱▱▱▱▱ · el foco vuelve a las <!date/)
    record = apply(record, anaId(record), { type: 'end' }, T0 + RHYTHMS.long.focusMs + 1000).record
    record = apply(record, anaId(record), { type: 'set_goal_result', result: 'reached' }, T0 + RHYTHMS.long.focusMs + 2000).record
    expect(statusLine(record.state, 'pt-BR', T0 + RHYTHMS.long.focusMs + 3000)).toBe(
      '✅ Sessão encerrada · 1 ciclo, 25 min de foco · meta atingida',
    )
  })
})

describe('barra de progresso', () => {
  const start = () => {
    const lobby = room()
    return apply(lobby, anaId(lobby), { type: 'start' }, T0).record
  }

  it('tem 5 trechos: num foco de 25 min, avança a cada 5 min', () => {
    const focus = start()
    expect(progressSteps(focus.state, T0)).toBe(0)
    expect(nextProgressAt(focus.state, T0)).toBe(T0 + 5 * MINUTE)
    expect(progressSteps(focus.state, T0 + 5 * MINUTE)).toBe(1)
    expect(nextProgressAt(focus.state, T0 + 5 * MINUTE)).toBe(T0 + 10 * MINUTE)
    expect(progressSteps(focus.state, T0 + 24 * MINUTE)).toBe(4)
    // O último trecho termina com a virada de fase, que já edita a mensagem.
    expect(nextProgressAt(focus.state, T0 + 24 * MINUTE)).toBe(Number.POSITIVE_INFINITY)
  })

  it('para com o foco pausado e continua de onde estava', () => {
    const focus = start()
    const paused = apply(focus, anaId(focus), { type: 'pause' }, T0 + 12 * MINUTE).record
    expect(progressSteps(paused.state, T0 + 50 * MINUTE)).toBe(2)
    expect(nextProgressAt(paused.state, T0 + 50 * MINUTE)).toBe(Number.POSITIVE_INFINITY)
    const resumed = apply(paused, anaId(paused), { type: 'resume' }, T0 + 30 * MINUTE).record
    expect(progressSteps(resumed.state, T0 + 30 * MINUTE)).toBe(2)
    // Tinham passado 12 min: o terceiro trecho fecha nos 15, 3 min depois de voltar.
    expect(nextProgressAt(resumed.state, T0 + 30 * MINUTE)).toBe(T0 + 33 * MINUTE)
  })

  it('a pausa esticada recalcula os trechos pelo tempo novo', () => {
    const focus = start()
    const breakStart = T0 + RHYTHMS.long.focusMs
    const pause = tick(focus, breakStart).record
    expect(nextProgressAt(pause.state, breakStart)).toBe(breakStart + MINUTE)
    const longer = apply(pause, anaId(pause), { type: 'extend' }, breakStart + 3 * MINUTE).record
    expect(progressSteps(longer.state, breakStart + 3 * MINUTE)).toBe(1)
    expect(nextProgressAt(longer.state, breakStart + 3 * MINUTE)).toBe(breakStart + 4 * MINUTE)
  })

  it('sala esperando ou encerrada não tem barra', () => {
    const lobby = room()
    expect(progressSteps(lobby.state, T0)).toBeNull()
    expect(nextProgressAt(lobby.state, T0)).toBe(Number.POSITIVE_INFINITY)
    const focus = start()
    const ended = apply(focus, anaId(focus), { type: 'end' }, T0 + MINUTE).record
    expect(progressSteps(ended.state, T0 + MINUTE)).toBeNull()
  })
})

describe('mensagens diretas', () => {
  it('saem nas viradas de fase, não a cada mudança', () => {
    const lobby = room()
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    expect(noticeFor(lobby.state, focus.state)).toBe('focus')
    const paused = apply(focus, anaId(focus), { type: 'pause' }, T0 + 1000).record
    expect(noticeFor(focus.state, paused.state)).toBeNull()
    const pause = tick(focus, T0 + RHYTHMS.long.focusMs).record
    expect(noticeFor(focus.state, pause.state)).toBe('break')
    const next = tick(pause, T0 + RHYTHMS.long.focusMs + RHYTHMS.long.breakMs).record
    expect(noticeFor(pause.state, next.state)).toBe('focus')
    const ended = apply(next, anaId(next), { type: 'end' }, T0 + RHYTHMS.long.focusMs + RHYTHMS.long.breakMs + 1).record
    expect(noticeFor(next.state, ended.state)).toBe('ended')
  })

  it('levam o link da sala no idioma de quem pediu', () => {
    const lobby = room()
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    const text = directMessage('focus', focus.state, link(), 'en')
    expect(text).toMatch(/^🍅 Focus 1 of 4 started in <https:\/\/pairmodoro\.com\/r\/lontra-calma-k7m2xq\|Lontra Calma>, until <!date/)
  })

  it('o aviso de 30 segundos sai uma vez por pausa, e só se alguém pediu', () => {
    const lobby = room()
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    const pause = tick(focus, T0 + RHYTHMS.long.focusMs).record
    const end = T0 + RHYTHMS.long.focusMs + RHYTHMS.long.breakMs
    expect(warningAt(pause.state, link())).toBe(Number.POSITIVE_INFINITY)
    const listening = link({ subscribers: [{ user: 'U2', locale: 'pt-BR' }] })
    expect(warningAt(pause.state, listening)).toBe(end - WARNING_MS)
    expect(warningAt(pause.state, markWarned(pause.state, listening))).toBe(Number.POSITIVE_INFINITY)
    expect(warningAt(focus.state, listening)).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('idioma do Slack', () => {
  it('cai nos três idiomas do site', () => {
    expect(toNameLocale('pt-BR')).toBe('pt-BR')
    expect(toNameLocale('es-LA')).toBe('es')
    expect(toNameLocale('en-GB')).toBe('en')
    expect(toNameLocale('fr-FR')).toBe('en')
    expect(toNameLocale(undefined)).toBe('en')
  })
})

describe('rotas do Slack', () => {
  const stub = {
    create: vi.fn(async () => true),
    integration: vi.fn(
      async (_kind: string, request: { type: string }): Promise<unknown> =>
        request.type === 'link' ? { ok: true } : { status: 'on', name: 'Lontra Calma' },
    ),
  }
  const limiter = { limit: vi.fn(async () => ({ success: true })) }
  const env = (extra: Record<string, unknown> = {}) =>
    ({
      SLACK_SIGNING_SECRET: SECRET,
      SLACK_BOT_TOKEN: 'xoxb-teste',
      ALLOW_DEMO_RHYTHM: 'false',
      CREATE_LIMITER: limiter,
      ROOMS: { getByName: vi.fn(() => stub) },
      ...extra,
    }) as unknown as Env

  async function post(path: string, body: string, secret = SECRET) {
    const timestamp = Math.floor(Date.now() / 1000)
    return new Request(`https://pairmodoro.com${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-slack-request-timestamp': String(timestamp),
        'x-slack-signature': await sign(body, timestamp, secret),
      },
      body,
    })
  }

  const slackApi = () =>
    vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.includes('users.info')) return Response.json({ ok: true, user: { locale: 'pt-BR' } })
      return Response.json({ ok: true })
    })

  it('sem o segredo de assinatura, as rotas não existem', async () => {
    const request = await post('/api/slack/commands', 'text=')
    const response = await slackRoute(request, env({ SLACK_SIGNING_SECRET: undefined }), '/api/slack/commands')
    expect(response?.status).toBe(404)
  })

  it('sem o token do workspace, o comando avisa que não deu para abrir o formulário', async () => {
    const fetcher = slackApi()
    const body = new URLSearchParams({ trigger_id: 't1', user_id: 'U1', team_id: 'T9', text: '' }).toString()
    const response = await slackRoute(await post('/api/slack/commands', body), env({ SLACK_BOT_TOKEN: undefined }), '/api/slack/commands', fetcher)
    expect(await response?.json()).toMatchObject({ response_type: 'ephemeral' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('recusa pedido sem a assinatura do Slack', async () => {
    const request = await post('/api/slack/commands', 'text=', 'outro-segredo')
    const response = await slackRoute(request, env(), '/api/slack/commands')
    expect(response?.status).toBe(401)
  })

  it('o comando abre o formulário com a meta digitada', async () => {
    const fetcher = slackApi()
    const body = new URLSearchParams({ trigger_id: 't1', user_id: 'U1', text: 'revisar PRs' }).toString()
    const response = await slackRoute(await post('/api/slack/commands', body), env(), '/api/slack/commands', fetcher)
    expect(response?.status).toBe(200)
    const open = fetcher.mock.calls.find(([url]) => String(url).endsWith('views.open'))
    const sent = JSON.parse(String(open?.[1]?.body)) as { trigger_id: string; view: { blocks: { element: { initial_value?: string } }[] } }
    expect(sent.trigger_id).toBe('t1')
    expect(sent.view.blocks[1].element.initial_value).toBe('revisar PRs')
  })

  it('o atalho abre o mesmo formulário, sem meta', async () => {
    const fetcher = slackApi()
    const body = new URLSearchParams({
      payload: JSON.stringify({ type: 'shortcut', callback_id: 'new_room', trigger_id: 't2', user: { id: 'U1' } }),
    }).toString()
    const response = await slackRoute(await post('/api/slack/interactions', body), env(), '/api/slack/interactions', fetcher)
    expect(response?.status).toBe(200)
    const open = fetcher.mock.calls.find(([url]) => String(url).endsWith('views.open'))
    const sent = JSON.parse(String(open?.[1]?.body)) as { trigger_id: string; view: { blocks: { element: { initial_value?: string } }[] } }
    expect(sent.trigger_id).toBe('t2')
    expect(sent.view.blocks[1].element.initial_value).toBeUndefined()
  })

  const submission = (values: Record<string, unknown>) =>
    new URLSearchParams({
      payload: JSON.stringify({
        type: 'view_submission',
        user: { id: 'U1', team_id: 'T1' },
        team: { id: 'T1' },
        view: { callback_id: 'create_room', private_metadata: JSON.stringify({ locale: 'pt-BR' }), state: { values } },
      }),
    }).toString()
  const filled = {
    rhythm: { value: { selected_option: { value: 'short' } } },
    goal: { value: { value: 'Fechar o checkout' } },
    channel: { value: { selected_conversation: 'C0123ABC' } },
  }

  it('o envio cria a sala sem dono e posta no canal escolhido', async () => {
    stub.create.mockClear()
    stub.integration.mockClear()
    const response = await slackRoute(await post('/api/slack/interactions', submission(filled)), env(), '/api/slack/interactions')
    expect(response?.status).toBe(200)
    expect(await response?.text()).toBe('')
    expect(stub.create).toHaveBeenCalledWith(
      expect.objectContaining({ rhythm: 'short', goal: 'Fechar o checkout', source: 'slack', metricKey: 'slack-T1-U1' }),
    )
    expect(stub.integration).toHaveBeenCalledWith(
      'slack',
      expect.objectContaining({
        type: 'link',
        team: 'T1',
        channel: 'C0123ABC',
        locale: 'pt-BR',
        origin: 'https://pairmodoro.com',
        createdBy: 'U1',
      }),
    )
  })

  it('canal privado sem o app: o erro aparece no campo do canal', async () => {
    stub.integration.mockResolvedValueOnce({ ok: false, error: 'not_in_channel' })
    const response = await slackRoute(await post('/api/slack/interactions', submission(filled)), env(), '/api/slack/interactions')
    expect(await response?.json()).toEqual({
      response_action: 'errors',
      errors: { channel: 'Adicione o Pairmodoro a este canal primeiro: digite /invite @Pairmodoro nele.' },
    })
  })

  it('a sessão demo só passa quando o servidor libera', async () => {
    const demo = { ...filled, rhythm: { value: { selected_option: { value: 'demo' } } } }
    const response = await slackRoute(await post('/api/slack/interactions', submission(demo)), env(), '/api/slack/interactions')
    expect(await response?.json()).toMatchObject({ response_action: 'errors', errors: { rhythm: expect.any(String) } })
  })

  it('o botão de avisos liga as mensagens diretas e confirma só para quem tocou', async () => {
    const fetcher = slackApi()
    const body = new URLSearchParams({
      payload: JSON.stringify({
        type: 'block_actions',
        user: { id: 'U2', team_id: 'T1' },
        response_url: 'https://hooks.slack.com/actions/T1/1/abc',
        actions: [{ action_id: 'notify', value: 'lontra-calma-k7m2xq' }],
      }),
    }).toString()
    const response = await slackRoute(await post('/api/slack/interactions', body), env(), '/api/slack/interactions', fetcher)
    expect(response?.status).toBe(200)
    expect(stub.integration).toHaveBeenCalledWith('slack', { type: 'notify', user: 'U2', locale: 'pt-BR' })
    const reply = fetcher.mock.calls.find(([url]) => String(url).startsWith('https://hooks.slack.com/'))
    expect(JSON.parse(String(reply?.[1]?.body))).toMatchObject({ response_type: 'ephemeral', replace_original: false })
  })

  it('a confirmação dos avisos escapa o nome da sala', async () => {
    stub.integration.mockResolvedValueOnce({ status: 'on', name: '<!channel> Time' })
    const fetcher = slackApi()
    const body = new URLSearchParams({
      payload: JSON.stringify({
        type: 'block_actions',
        user: { id: 'U2', team_id: 'T1' },
        response_url: 'https://hooks.slack.com/actions/T1/1/abc',
        actions: [{ action_id: 'notify', value: 'lontra-calma-k7m2xq' }],
      }),
    }).toString()
    await slackRoute(await post('/api/slack/interactions', body), env(), '/api/slack/interactions', fetcher)
    const reply = fetcher.mock.calls.find(([url]) => String(url).startsWith('https://hooks.slack.com/'))
    const text = JSON.parse(String(reply?.[1]?.body)).text as string
    expect(text).toContain('*&lt;!channel&gt; Time*')
    expect(text).not.toContain('<!channel>')
  })
})

describe('o Slack como integração da sala', () => {
  function setup(options: { token?: string; storage?: Partial<SyncKvStorage>; retryDelays?: number[] } = {}) {
    const stored = new Map<string, unknown>()
    const work: Promise<unknown>[] = []
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ ok: true, ts: '9.9', channel: 'C123' }))
    const host: IntegrationHost = {
      env: { SLACK_BOT_TOKEN: 'token' in options ? options.token : 'xoxb-teste' } as unknown as Env,
      storage: {
        get: (key: string) => stored.get(key),
        put: (key: string, value: unknown) => void stored.set(key, value),
        ...options.storage,
      } as unknown as SyncKvStorage,
      background: (promise) => void work.push(promise),
    }
    const slack = slackIntegration(host, fetcher, options.retryDelays)
    /** As chamadas feitas em segundo plano: [método, corpo]. */
    const calls = async () => {
      await Promise.all(work.splice(0))
      const made = fetcher.mock.calls.map(([url, init]) => [String(url).split('/').pop(), JSON.parse(String(init?.body))])
      fetcher.mockClear()
      return made as [string, Record<string, unknown>][]
    }
    return { slack, stored, calls, host, fetcher }
  }

  const linkRequest = { type: 'link', team: 'T1', channel: 'C123', locale: 'pt-BR', origin: 'https://pairmodoro.com', createdBy: 'U1' }

  it('posta a mensagem da sala e guarda onde ela ficou, fora do registro da sala', async () => {
    const { slack, stored, calls } = setup()
    expect(await slack.request(linkRequest, room())).toEqual({ ok: true })
    const [[method, body]] = await calls()
    expect(method).toBe('chat.postMessage')
    expect(body.channel).toBe('C123')
    expect(stored.get('slack')).toMatchObject({ team: 'T1', channel: 'C123', ts: '9.9', subscribers: [] })
  })

  it('sem o token do workspace, não posta e diz por quê', async () => {
    const { slack, calls } = setup({ token: undefined })
    expect(await slack.request(linkRequest, room())).toEqual({ ok: false, error: 'no_token' })
    expect(await calls()).toEqual([])
  })

  it('edita a mensagem só quando algo visível muda, e avisa quem pediu na virada de fase', async () => {
    const { slack, calls } = setup()
    const lobby = room()
    await slack.request(linkRequest, lobby)
    await calls()
    expect(await slack.request({ type: 'notify', user: 'U2', locale: 'en' }, lobby)).toEqual({ status: 'on', name: 'Lontra Calma' })

    slack.changed(lobby, { ...lobby }, T0)
    expect(await calls()).toEqual([])

    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    slack.changed(lobby, focus, T0)
    const made = await calls()
    expect(made.map(([method]) => method)).toEqual(['chat.update', 'chat.postMessage'])
    expect(made[0][1]).toMatchObject({ channel: 'C123', ts: '9.9' })
    expect(made[1][1]).toMatchObject({ channel: 'U2', text: expect.stringContaining('Focus 1 of 4') })

    expect(await slack.request({ type: 'notify', user: 'U2', locale: 'en' }, focus)).toMatchObject({ status: 'off' })
  })

  it('a barra avança editando a mensagem no alarme, sem mandar mensagem a ninguém', async () => {
    const { slack, calls } = setup()
    const lobby = room()
    await slack.request(linkRequest, lobby)
    await slack.request({ type: 'notify', user: 'U2', locale: 'pt-BR' }, lobby)
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    slack.changed(lobby, focus, T0)
    await calls()

    const step = RHYTHMS.long.focusMs / 5
    expect(slack.deadline(focus, T0)).toBe(T0 + step)
    slack.alarm(focus, T0 + step - 1)
    expect(await calls()).toEqual([])
    slack.alarm(focus, T0 + step)
    const made = await calls()
    expect(made.map(([method]) => method)).toEqual(['chat.update'])
    expect(JSON.stringify(made[0][1].blocks)).toContain('▰▱▱▱▱')
    slack.alarm(focus, T0 + step + 1000)
    expect(await calls()).toEqual([])
    expect(slack.deadline(focus, T0 + step)).toBe(T0 + 2 * step)

    const paused = apply(focus, anaId(focus), { type: 'pause' }, T0 + step + 1000).record
    expect(slack.deadline(paused, T0 + step + 1000)).toBe(Number.POSITIVE_INFINITY)
  })

  it('o aviso dos 30 segundos sai uma vez só, e só com alguém para avisar', async () => {
    const { slack, calls } = setup()
    const lobby = room()
    await slack.request(linkRequest, lobby)
    const breakStart = T0 + RHYTHMS.long.focusMs
    const pause = tick(apply(lobby, anaId(lobby), { type: 'start' }, T0).record, breakStart).record
    // No último trecho da barra, o único prazo que sobra é o do aviso.
    const lastStep = breakStart + (RHYTHMS.long.breakMs * 4) / 5
    expect(slack.deadline(pause, lastStep)).toBe(Number.POSITIVE_INFINITY)

    await slack.request({ type: 'notify', user: 'U2', locale: 'pt-BR' }, pause)
    const due = (pause.state.phaseEndsAt as number) - WARNING_MS
    expect(slack.deadline(pause, lastStep)).toBe(due)
    await calls()

    const messages = async () => (await calls()).filter(([method]) => method === 'chat.postMessage')
    slack.alarm(pause, due - 1)
    expect(await messages()).toEqual([])
    slack.alarm(pause, due)
    const made = await messages()
    expect(made).toHaveLength(1)
    expect(made[0][1]).toMatchObject({ channel: 'U2' })
    slack.alarm(pause, due + 1000)
    expect(await messages()).toEqual([])
    expect(slack.deadline(pause, due + 1000)).toBe(Number.POSITIVE_INFINITY)
  })

  it('repete a edição da mensagem que falhou por um tropeço passageiro', async () => {
    const { slack, calls, fetcher } = setup({ retryDelays: [0] })
    const lobby = room()
    await slack.request(linkRequest, lobby)
    await calls()
    // A edição do começo do foco falha uma vez (5xx) e passa na segunda tentativa.
    fetcher.mockResolvedValueOnce(new Response(null, { status: 500 }))
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    slack.changed(lobby, focus, T0)
    const updates = (await calls()).filter(([method]) => method === 'chat.update')
    expect(updates).toHaveLength(2)
  })

  it('não repete uma chamada que deu certo', async () => {
    const { slack, calls } = setup({ retryDelays: [0] })
    const lobby = room()
    await slack.request(linkRequest, lobby)
    await calls()
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    slack.changed(lobby, focus, T0)
    const updates = (await calls()).filter(([method]) => method === 'chat.update')
    expect(updates).toHaveLength(1)
  })

  it('não reenvia a mensagem direta que estourou o tempo: o Slack pode já ter postado', async () => {
    const { slack, calls, fetcher } = setup({ retryDelays: [0, 0] })
    const lobby = room()
    await slack.request(linkRequest, lobby)
    await slack.request({ type: 'notify', user: 'U2', locale: 'pt-BR' }, lobby)
    await calls()
    fetcher.mockImplementation(async (url) => {
      if (String(url).endsWith('chat.postMessage')) throw new DOMException('The operation timed out.', 'TimeoutError')
      return Response.json({ ok: true })
    })
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    slack.changed(lobby, focus, T0)
    const made = await calls()
    expect(made.filter(([method]) => method === 'chat.postMessage')).toHaveLength(1)
    expect(made.filter(([method]) => method === 'chat.update')).toHaveLength(1)
  })

  it('não repete a edição que o Slack recusou de vez', async () => {
    for (const refusal of [
      () => Response.json({ ok: false, error: 'channel_not_found' }),
      () => Response.json({ ok: false, error: 'invalid_auth' }),
      () => new Response(null, { status: 429 }),
    ]) {
      const { slack, calls, fetcher, stored } = setup({ retryDelays: [0, 0] })
      const lobby = room()
      await slack.request(linkRequest, lobby)
      await calls()
      fetcher.mockImplementation(async () => refusal())
      const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
      slack.changed(lobby, focus, T0)
      expect((await calls()).map(([method]) => method)).toEqual(['chat.update'])
      // Sem mudança visível, não insiste: só a próxima versão da mensagem tenta de novo.
      expect((stored.get('slack') as SlackLink).sent).not.toBe('')
      slack.changed(focus, { ...focus }, T0)
      expect(await calls()).toEqual([])
    }
  })

  it('a edição que falhou até o fim sai de novo na próxima atualização', async () => {
    const { slack, calls, fetcher, stored } = setup({ retryDelays: [0, 0] })
    const lobby = room()
    await slack.request(linkRequest, lobby)
    await calls()
    fetcher.mockImplementation(async () => new Response(null, { status: 503 }))
    const focus = apply(lobby, anaId(lobby), { type: 'start' }, T0).record
    slack.changed(lobby, focus, T0)
    // A primeira tentativa e as duas repetições, todas com 5xx.
    const failed = await calls()
    expect(failed.map(([method]) => method)).toEqual(['chat.update', 'chat.update', 'chat.update'])
    expect((stored.get('slack') as SlackLink).sent).toBe('')

    // O Slack voltou: nada visível mudou, mas a mensagem do canal ficou para trás e é reenviada.
    fetcher.mockImplementation(async () => Response.json({ ok: true }))
    slack.changed(focus, { ...focus }, T0)
    const resent = await calls()
    expect(resent.map(([method]) => method)).toEqual(['chat.update'])
    expect(resent[0][1].blocks).toEqual(failed[0][1].blocks)
    slack.changed(focus, { ...focus }, T0)
    expect(await calls()).toEqual([])
  })

  it('quando a sala expira, a mensagem fica sem os botões e a integração esquece a sala', async () => {
    const { slack, calls } = setup()
    const lobby = room()
    await slack.request(linkRequest, lobby)
    await calls()
    slack.expired(lobby)
    const [[method, body]] = await calls()
    expect(method).toBe('chat.update')
    expect(JSON.stringify(body.blocks)).not.toContain('"actions"')
    slack.changed(lobby, apply(lobby, anaId(lobby), { type: 'start' }, T0).record, T0)
    expect(await calls()).toEqual([])
  })

  it('sala que não veio do Slack não faz nada', async () => {
    const { slack, calls } = setup()
    const lobby = room()
    slack.changed(lobby, apply(lobby, anaId(lobby), { type: 'start' }, T0).record, T0)
    expect(slack.deadline(lobby, T0)).toBe(Number.POSITIVE_INFINITY)
    expect(await slack.request({ type: 'notify', user: 'U2', locale: 'pt-BR' }, lobby)).toEqual({ status: 'gone' })
    expect(await calls()).toEqual([])
  })

  it('erro numa integração fica registrado e não derruba a sala', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { host } = setup({
      storage: {
        get: () => {
          throw new Error('disco cheio')
        },
      },
    })
    const integrations = new Integrations(host)
    const lobby = room()
    expect(() => integrations.changed(lobby, { ...lobby }, T0)).not.toThrow()
    expect(integrations.deadline(lobby, T0)).toBe(Number.POSITIVE_INFINITY)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('disco cheio'))
    warn.mockRestore()
  })
})

describe('manifesto do app', () => {
  it('aponta para as rotas e usa os mesmos identificadores do código', () => {
    expect(manifest.features.slash_commands[0].url).toBe(`https://pairmodoro.com${COMMANDS_PATH}`)
    expect(manifest.settings.interactivity.request_url).toBe(`https://pairmodoro.com${INTERACTIONS_PATH}`)
    expect(manifest.features.shortcuts[0].callback_id).toBe(SHORTCUT_CALLBACK)
    expect(manifest.oauth_config.scopes.bot.sort()).toEqual(['chat:write', 'chat:write.public', 'commands', 'users:read'])
  })
})
