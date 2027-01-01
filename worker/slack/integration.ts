/**
 * O Slack como integração da sala: a mensagem no canal que acompanha a sala (com a barra
 * de progresso da fase), as mensagens diretas de quem pediu aviso e o aviso de que o foco
 * volta em 30 segundos. A sala só chama os ganchos de `RoomIntegration`; tudo que é do
 * Slack mora nesta pasta.
 */
import type { NameLocale } from '../../shared/names.ts'
import type { RoomRecord } from '../../shared/room.ts'
import type { IntegrationHost, RoomIntegration } from '../integrations.ts'
import { callSlack, type Fetcher } from './api.ts'
import { botToken } from './installations.ts'
import {
  directMessage,
  markWarned,
  nextProgressAt,
  noticeFor,
  roomMessage,
  warningAt,
  type Notice,
  type SlackLink,
} from './views.ts'

/** Chave da integração no armazenamento da sala. */
const LINK_KEY = 'slack'
const MAX_SUBSCRIBERS = 50

export interface LinkRequest {
  type: 'link'
  team: string
  channel: string
  locale: NameLocale
  origin: string
  createdBy: string
}

export interface NotifyRequest {
  type: 'notify'
  user: string
  locale: NameLocale
}

/** O que as rotas do Slack pedem à sala. */
export type SlackRequest = LinkRequest | NotifyRequest

export interface LinkResult {
  ok: boolean
  error?: string
}

export interface NotifyResult {
  status: 'on' | 'off' | 'gone'
  name?: string
}

type Call = [method: string, body: Record<string, unknown>]

/** Espera entre as tentativas de uma chamada ao Slack que falhou, em segundo plano. */
const RETRY_DELAYS_MS = [1_000, 4_000]

/**
 * Falha passageira, como `callSlack` a conta: o Slack tropeçou (`http_5xx`) ou a chamada não
 * se completou (`network` ou o nome da exceção, como `TimeoutError`). Os erros que o próprio
 * Slack devolve vêm em minúsculas (`channel_not_found`) e são permanentes, como o `http_429`.
 */
function isTransient(error: string | undefined): boolean {
  return error !== undefined && (/^http_5\d\d$/.test(error) || error === 'network' || /^[A-Z]/.test(error))
}

export function slackIntegration(host: IntegrationHost, fetcher: Fetcher = fetch, retryDelays: readonly number[] = RETRY_DELAYS_MS): RoomIntegration {
  /** Cópia do vínculo. `undefined`: ainda não leu. `null`: a sala não veio do Slack. */
  let cached: SlackLink | null | undefined

  const load = (): SlackLink | null => {
    if (cached === undefined) cached = host.storage.get<SlackLink>(LINK_KEY) ?? null
    return cached
  }

  const save = (link: SlackLink): void => {
    host.storage.put(LINK_KEY, link)
    cached = link
  }

  /**
   * A edição não chegou ao Slack, mas `refresh` já a guardou como enviada. Esquece essa
   * versão para a próxima atualização reenviar, a menos que outra mais nova já tenha saído.
   */
  const forget = (blocks: unknown): void => {
    const current = load()
    if (current && current.sent === JSON.stringify(blocks)) save({ ...current, sent: '' })
  }

  /**
   * Uma chamada ao Slack, em segundo plano: o relógio da sala não espera nem depende disto.
   * Só a edição da mensagem do canal (`chat.update`) é repetida, e só em falha passageira:
   * editar duas vezes com o mesmo conteúdo não muda nada. Mensagem nova (`chat.postMessage`)
   * nunca é repetida: depois de um tempo esgotado não dá para saber se o Slack postou, e
   * insistir poderia mandar o mesmo aviso duas vezes. Erro permanente (`channel_not_found`,
   * `invalid_auth`, `ratelimited`) também não: insistir não resolve.
   */
  const attempt = async (token: string, [method, body]: Call): Promise<void> => {
    const retries = method === 'chat.update' ? retryDelays.length : 0
    for (let tries = 0; ; tries += 1) {
      const result = await callSlack(token, method, body, fetcher)
      if (result.ok) return
      const transient = isTransient(result.error)
      if (transient && tries < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelays[tries]))
        continue
      }
      console.warn(JSON.stringify({ slack: 'call_failed', error: result.error ?? 'unknown' }))
      if (transient && method === 'chat.update') forget(body.blocks)
      return
    }
  }

  /** Chamadas em segundo plano, com o token do workspace da sala. */
  const send = (link: SlackLink, calls: Call[]): void => {
    if (calls.length === 0) return
    host.background(
      (async () => {
        const token = await botToken(host.env, link.team)
        if (!token) return console.warn(JSON.stringify({ slack: 'no_token' }))
        await Promise.all(calls.map((call) => attempt(token, call)))
      })(),
    )
  }

  /** Edita a mensagem do canal se algo visível mudou desde a última versão enviada. */
  const refresh = (record: RoomRecord, current: SlackLink, now: number): Call[] => {
    const message = roomMessage(record.state, current, now)
    const sent = JSON.stringify(message.blocks)
    if (sent === current.sent) return []
    save({ ...current, sent })
    return [['chat.update', { channel: current.channel, ts: current.ts, ...message }]]
  }

  const directMessages = (notice: Notice | 'warning', record: RoomRecord, link: SlackLink): Call[] =>
    link.subscribers.map(({ user, locale }) => [
      'chat.postMessage',
      { channel: user, text: directMessage(notice, record.state, link, locale), unfurl_links: false },
    ])

  /** Posta a mensagem da sala no canal e guarda onde ela ficou, para editá-la depois. */
  const link = async (request: LinkRequest, record: RoomRecord | null): Promise<LinkResult> => {
    if (!record) return { ok: false, error: 'unavailable' }
    const token = await botToken(host.env, request.team)
    if (!token) return { ok: false, error: 'no_token' }
    const { team, channel, locale, origin, createdBy } = request
    const draft: SlackLink = { team, channel, locale, origin, createdBy, ts: '', subscribers: [], sent: '', warned: null }
    const message = roomMessage(record.state, draft, Date.now())
    const result = await callSlack(token, 'chat.postMessage', { channel, ...message }, fetcher)
    if (!result.ok || typeof result.ts !== 'string') return { ok: false, error: result.error ?? 'unknown' }
    save({
      ...draft,
      channel: typeof result.channel === 'string' ? result.channel : channel,
      ts: result.ts,
      sent: JSON.stringify(message.blocks),
    })
    return { ok: true }
  }

  /** Liga ou desliga as mensagens diretas de uma pessoa sobre esta sala. */
  const notify = (request: NotifyRequest, record: RoomRecord | null): NotifyResult => {
    const current = load()
    if (!record || !current) return { status: 'gone' }
    const subscribed = current.subscribers.some((item) => item.user === request.user)
    const subscribers = subscribed
      ? current.subscribers.filter((item) => item.user !== request.user)
      : [...current.subscribers, { user: request.user, locale: request.locale }].slice(-MAX_SUBSCRIBERS)
    save({ ...current, subscribers })
    return { status: subscribed ? 'off' : 'on', name: record.state.name }
  }

  return {
    async request(input, record) {
      const request = input as SlackRequest
      if (request.type === 'link') return link(request, record)
      if (request.type === 'notify') return notify(request, record)
      throw new Error('pedido desconhecido')
    },

    /** Edita a mensagem quando algo visível mudou e avisa quem pediu nas viradas de fase. */
    changed(before, after, now) {
      const current = load()
      if (!current) return
      const calls = refresh(after, current, now)
      const notice = noticeFor(before.state, after.state)
      if (notice) calls.push(...directMessages(notice, after, current))
      send(current, calls)
    },

    /** O próximo avanço da barra ou o aviso dos 30 segundos, o que vier antes. */
    deadline(record, now) {
      const current = load()
      if (!current) return Number.POSITIVE_INFINITY
      return Math.min(warningAt(record.state, current), nextProgressAt(record.state, now))
    },

    /** Avança a barra no canal e manda o aviso de que o foco volta em 30 segundos. */
    alarm(record, now) {
      let current = load()
      if (!current) return
      const calls = refresh(record, current, now)
      current = load() as SlackLink
      if (warningAt(record.state, current) <= now) {
        save(markWarned(record.state, current))
        calls.push(...directMessages('warning', record, current))
      }
      send(current, calls)
    },

    /** A mensagem no canal fica, mas sem os botões: a sala não existe mais. */
    expired(record) {
      const current = load()
      cached = null
      if (!current) return
      const message = roomMessage(record.state, current, Date.now(), { expired: true })
      send(current, [['chat.update', { channel: current.channel, ts: current.ts, ...message }]])
    },
  }
}

/** A sala vista pelas rotas do Slack, com os pedidos e respostas já tipados. */
export function slackRoom(env: Env, slug: string) {
  const room = env.ROOMS.getByName(slug)
  return {
    link: (input: Omit<LinkRequest, 'type'>) => room.integration('slack', { type: 'link', ...input }) as Promise<LinkResult>,
    notify: (user: string, locale: NameLocale) =>
      room.integration('slack', { type: 'notify', user, locale }) as Promise<NotifyResult>,
  }
}
