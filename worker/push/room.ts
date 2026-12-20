/**
 * Aviso de virada de fase com a página fechada. É uma integração da sala, como o Slack:
 * a sala avisa que mudou, e esta integração manda push para quem pediu e não está com a
 * sala aberta. Quem está com a aba aberta (mesmo escondida) já recebe o aviso do próprio
 * navegador, então fica de fora para não chegar em dobro.
 *
 * O pedido vale para a sessão em andamento: quem fecha a aba no meio continua recebendo
 * até a sessão acabar. Sair pelo botão ou ser tirado da sala cancela na hora.
 */
import { RHYTHMS, isValidKey } from '../../shared/protocol.ts'
import type { RoomRecord } from '../../shared/room.ts'
import type { IntegrationHost, RoomIntegration } from '../integrations.ts'
import { vapidKeys } from './keys.ts'
import { isPushLocale, phaseText, type PhaseNotice, type PushLocale } from './text.ts'
import { parseTarget, sendPush, type PushTarget, type VapidKeys } from './webpush.ts'

const STORAGE_KEY = 'push'
/** Mais que as 8 pessoas da sala: cada uma pode ter o celular e o computador. */
const MAX_SUBSCRIBERS = 16
/** Aviso de fase velho não serve: se o aparelho ficar 5 minutos sem rede, ele é descartado. */
const PHASE_TTL_SECONDS = 300

interface Subscriber {
  /** Chave do navegador: é ela que diz quem é quem na sala (`record.keys`). */
  key: string
  memberId: string
  target: PushTarget
  locale: PushLocale
  at: number
}

export type PushRequest =
  | { action: 'subscribe'; key: string; memberId: string; target: unknown; locale: unknown }
  | { action: 'unsubscribe'; key: string }

export type PushReply = { ok: true } | { ok: false; error: 'invalid' | 'forbidden' | 'not_found' }

/** O que mudou na fase, do ponto de vista de quem está longe da sala. */
export function phaseNotice(before: RoomRecord, after: RoomRecord): PhaseNotice | null {
  const was = before.state
  const now = after.state
  const rhythm = RHYTHMS[now.rhythm]
  if (now.phase === was.phase && now.cycle === was.cycle) return null
  if (now.phase === 'focus') return { kind: 'focus', cycle: now.cycle, cycles: rhythm.cycles }
  if (now.phase === 'break' && was.phase === 'focus') {
    return now.cycle >= rhythm.cycles
      ? { kind: 'finalBreak', restMs: rhythm.finalBreakMs }
      : { kind: 'break', restMs: rhythm.breakMs }
  }
  if (now.phase === 'ended' && was.phase !== 'ended') return { kind: 'ended' }
  return null
}

export function pushIntegration(host: IntegrationHost, fetcher: typeof fetch = fetch): RoomIntegration {
  const read = (): Subscriber[] => host.storage.get<Subscriber[]>(STORAGE_KEY) ?? []
  const write = (list: Subscriber[]): void => {
    if (list.length > 0) host.storage.put(STORAGE_KEY, list)
    else host.storage.delete(STORAGE_KEY)
  }

  async function deliver(list: Subscriber[], record: RoomRecord, notice: PhaseNotice, vapid: VapidKeys): Promise<void> {
    const url = `/r/${record.state.slug}`
    const results = await Promise.all(
      list.map((subscriber) =>
        sendPush(
          subscriber.target,
          { ...phaseText(subscriber.locale, record.state.name, notice), url, tag: 'pairmodoro-phase' },
          vapid,
          { ttl: PHASE_TTL_SECONDS, urgency: 'high', topic: 'phase', fetcher },
        ),
      ),
    )
    const dead = new Set(list.filter((_, index) => results[index] === 'gone').map((item) => item.target.endpoint))
    if (dead.size > 0) write(read().filter((item) => !dead.has(item.target.endpoint)))
  }

  return {
    async request(input, record): Promise<PushReply> {
      if (!record) return { ok: false, error: 'not_found' }
      const request = input as PushRequest
      if (!isValidKey(request?.key)) return { ok: false, error: 'invalid' }
      if (request.action === 'unsubscribe') {
        write(read().filter((item) => item.key !== request.key))
        return { ok: true }
      }
      const target = parseTarget(request.target)
      if (request.action !== 'subscribe' || !target || !isPushLocale(request.locale)) return { ok: false, error: 'invalid' }
      // Só quem é a pessoa pode pedir aviso por ela: a chave do navegador tem de ser a dela.
      if (typeof request.memberId !== 'string' || record.keys[request.key] !== request.memberId) {
        return { ok: false, error: 'forbidden' }
      }
      const others = read().filter((item) => item.key !== request.key && item.target.endpoint !== target.endpoint)
      const next: Subscriber = { key: request.key, memberId: request.memberId, target, locale: request.locale, at: Date.now() }
      write([...others, next].slice(-MAX_SUBSCRIBERS))
      return { ok: true }
    },

    changed(before, after) {
      const original = read()
      if (original.length === 0) return
      // Sumiu da sala alguém que estava conectado: saiu pelo botão ou foi tirado. Quem só
      // fechou a aba some depois, já desconectado, e continua recebendo até o fim da sessão.
      const left = new Set(
        before.state.members
          .filter((member) => member.connected && !after.state.members.some((other) => other.id === member.id))
          .map((member) => member.id),
      )
      let list = original.filter((item) => !left.has(item.memberId))

      const notice = phaseNotice(before, after)
      if (notice) {
        const away = list.filter((item) => {
          const member = after.state.members.find((other) => other.id === item.memberId)
          return !member?.connected
        })
        const vapid = vapidKeys(host.env)
        if (vapid && away.length > 0) host.background(deliver(away, after, notice, vapid))
        // Sessão acabou: quem ainda está na sala pede de novo na próxima rodada.
        if (notice.kind === 'ended') list = []
      }
      if (list.length !== original.length) write(list)
    },

    deadline: () => Number.POSITIVE_INFINITY,
    alarm() {},
    // A gravação da sala é apagada inteira junto com ela.
    expired() {},
  }
}
