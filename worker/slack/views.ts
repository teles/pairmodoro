/**
 * O que o app mostra no Slack: o formulário de nova sala, a mensagem da sala no canal
 * e as mensagens diretas. Tudo aqui é função pura do estado da sala.
 */
import type { NameLocale } from '../../shared/names.ts'
import { phaseDurationMs, remainingMs } from '../../shared/room.ts'
import {
  MAX_GOAL_LENGTH,
  PUBLIC_RHYTHMS,
  RHYTHMS,
  WARNING_MS,
  sessionMs,
  type RhythmId,
  type RoomState,
} from '../../shared/protocol.ts'
import { slackText, type Parts } from './text.ts'

/** O que a sala guarda sobre a mensagem dela no Slack. Fica fora do estado: nunca vai para o navegador. */
export interface SlackLink {
  /** Workspace da sala: é por ele que se acha o token do bot. */
  team: string
  channel: string
  /** Identificador da mensagem no canal, para editá-la. */
  ts: string
  locale: NameLocale
  origin: string
  createdBy: string
  subscribers: { user: string; locale: NameLocale }[]
  /** Os blocos da última versão enviada: só edita a mensagem quando algo mudou. */
  sent: string
  /** Pausa cujo aviso de 30 segundos já saiu ("ciclo:fim"). */
  warned: string | null
}

export const CREATE_CALLBACK = 'create_room'
export const SHORTCUT_CALLBACK = 'new_room'
export const NOTIFY_ACTION = 'notify'
export const JOIN_ACTION = 'join'

export function parts(ms: number): Parts {
  const total = Math.round(ms / 1000)
  return { hours: Math.floor(total / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60 }
}

/** O Slack escapa só estes três: o resto do texto vale como está. */
export function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Hora que o Slack mostra no fuso de cada pessoa. O texto depois da barra é a reserva. */
export function slackTime(ms: number): string {
  const date = new Date(ms)
  const fallback = `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} UTC`
  return `<!date^${Math.floor(ms / 1000)}^{time}|${fallback}>`
}

const plain = (text: string) => ({ type: 'plain_text', text, emoji: true })

export function newRoomModal(locale: NameLocale, options: { demo: boolean; goal: string }) {
  const t = slackText(locale)
  const ids: RhythmId[] = options.demo ? [...PUBLIC_RHYTHMS, 'demo'] : PUBLIC_RHYTHMS
  const radio = ids.map((id) => ({
    text: plain(`${t.rhythm[id].label} · ${t.length(parts(sessionMs(RHYTHMS[id])))}`),
    description: plain(t.rhythm[id].detail),
    value: id,
  }))
  const goal = options.goal.trim().slice(0, MAX_GOAL_LENGTH)
  return {
    type: 'modal',
    callback_id: CREATE_CALLBACK,
    private_metadata: JSON.stringify({ locale }),
    title: plain(t.modalTitle),
    submit: plain(t.modalSubmit),
    close: plain(t.modalClose),
    blocks: [
      {
        type: 'input',
        block_id: 'rhythm',
        label: plain(t.rhythmLabel),
        element: { type: 'radio_buttons', action_id: 'value', options: radio, initial_option: radio[0] },
      },
      {
        type: 'input',
        block_id: 'goal',
        optional: true,
        label: plain(t.goalLabel),
        element: {
          type: 'plain_text_input',
          action_id: 'value',
          max_length: MAX_GOAL_LENGTH,
          placeholder: plain(t.goalPlaceholder),
          ...(goal ? { initial_value: goal } : {}),
        },
      },
      {
        type: 'input',
        block_id: 'channel',
        label: plain(t.channelLabel),
        element: {
          type: 'conversations_select',
          action_id: 'value',
          default_to_current_conversation: true,
          filter: { include: ['public', 'private'], exclude_bot_users: true },
        },
      },
    ],
  }
}

export function roomUrl(link: SlackLink, slug: string): string {
  return `${link.origin}/r/${slug}`
}

/**
 * Quem está na sala agora, pelos apelidos. Os mesmos nomes aparecem para qualquer um que
 * abra o link, então mostrá-los no canal não expõe nada novo.
 */
export function peopleLine(state: RoomState, locale: NameLocale): string {
  const t = slackText(locale)
  const names = state.members.filter((member) => member.connected).map((member) => `*${escape(member.name)}*`)
  if (names.length === 0) return t.nobody
  return t.inRoom(new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names))
}

/**
 * A barra de progresso da fase tem 5 trechos: num foco de 25 min, cada um vale 5 min.
 * Ela avança editando a mensagem, então são no máximo 5 edições por fase, sem avisar
 * ninguém. O minuto exato fica no horário ao lado ("até 15:25"), que não envelhece.
 */
export const PROGRESS_STEPS = 5

/** Quantos trechos da fase já passaram. `null`: a fase não tem relógio (sala esperando ou encerrada). */
export function progressSteps(state: RoomState, now: number): number | null {
  if (state.phase !== 'focus' && state.phase !== 'break') return null
  const total = phaseDurationMs(state)
  if (total <= 0) return null
  const elapsed = total - remainingMs(state, now)
  return Math.min(PROGRESS_STEPS, Math.max(0, Math.floor((elapsed * PROGRESS_STEPS) / total)))
}

export function progressBar(steps: number): string {
  return '▰'.repeat(steps) + '▱'.repeat(PROGRESS_STEPS - steps)
}

/**
 * Quando a barra avança de novo. `Infinity`: não avança, porque o foco está pausado, a
 * fase não tem relógio ou já está no último trecho (a virada de fase edita a mensagem).
 */
export function nextProgressAt(state: RoomState, now: number): number {
  const steps = progressSteps(state, now)
  if (steps === null || state.paused || state.phaseEndsAt === null) return Number.POSITIVE_INFINITY
  const total = phaseDurationMs(state)
  const start = state.phaseEndsAt - total
  const next = start + Math.ceil(((steps + 1) * total) / PROGRESS_STEPS)
  return next < state.phaseEndsAt ? next : Number.POSITIVE_INFINITY
}

/** A linha de situação da sala: fase, progresso e horário. */
export function statusLine(state: RoomState, locale: NameLocale, now: number): string {
  const t = slackText(locale)
  const cycles = RHYTHMS[state.rhythm].cycles
  const at = state.phaseEndsAt
  const bar = progressBar(progressSteps(state, now) ?? 0)
  let phase: string
  if (state.phase === 'focus') {
    phase =
      state.paused || at === null
        ? `${t.paused(state.cycle, cycles)} · ${bar}`
        : t.focus(state.cycle, cycles, slackTime(at), bar)
  } else if (state.phase === 'break' && at !== null) {
    phase = state.cycle >= cycles ? t.finalBreak(slackTime(at), bar) : t.break(slackTime(at), bar)
  } else if (state.phase === 'ended') {
    phase = t.ended(state.cycle, t.length(parts(state.focusedMs)))
    if (state.goal && state.goalResult) phase += ` · ${t.result[state.goalResult]}`
  } else {
    phase = t.lobby
  }
  return phase
}

export function roomMessage(state: RoomState, link: SlackLink, now: number, options: { expired?: boolean } = {}) {
  const t = slackText(link.locale)
  const url = roomUrl(link, state.slug)
  const name = escape(state.name)
  const session = `${t.session[state.rhythm]} · ${t.length(parts(sessionMs(RHYTHMS[state.rhythm])))}`
  const lines = [`*<${url}|${name}>*`, session]
  if (state.goal) lines.push(`>${t.goal}: ${escape(state.goal)}`)
  // Sala expirada não tem mais ninguém: a linha some junto com os botões.
  if (!options.expired) lines.push(peopleLine(state, link.locale))
  const blocks: unknown[] = [
    { type: 'section', text: { type: 'mrkdwn', text: lines.join('\n') } },
    {
      type: 'context',
      elements: [
        { type: 'mrkdwn', text: options.expired ? t.expired : statusLine(state, link.locale, now) },
        { type: 'mrkdwn', text: t.createdBy(`<@${link.createdBy}>`) },
      ],
    },
  ]
  if (!options.expired) {
    blocks.push({
      type: 'actions',
      block_id: 'room',
      elements: [
        { type: 'button', action_id: JOIN_ACTION, text: plain(t.join), url, style: 'primary' },
        { type: 'button', action_id: NOTIFY_ACTION, text: plain(t.notify), value: state.slug },
      ],
    })
  }
  // O nome pode ter sido escrito por quem administra a sala: vai escapado, como nos blocos.
  return { text: t.messageText(name), blocks, unfurl_links: false, unfurl_media: false }
}

export type Notice = 'focus' | 'break' | 'ended'

/** O que mudou de fase entre um estado e o outro, para as mensagens diretas. */
export function noticeFor(before: RoomState, after: RoomState): Notice | null {
  if (after.phase === 'focus' && (before.phase !== 'focus' || before.cycle !== after.cycle)) return 'focus'
  if (after.phase === 'break' && before.phase !== 'break') return 'break'
  if (after.phase === 'ended' && before.phase !== 'ended') return 'ended'
  return null
}

export function directMessage(notice: Notice | 'warning', state: RoomState, link: SlackLink, locale: NameLocale): string {
  const t = slackText(locale)
  const room = `<${roomUrl(link, state.slug)}|${escape(state.name)}>`
  const cycles = RHYTHMS[state.rhythm].cycles
  const at = state.phaseEndsAt
  switch (notice) {
    case 'focus':
      return at === null ? t.paused(state.cycle, cycles) : t.dmFocus(state.cycle, cycles, room, slackTime(at))
    case 'break': {
      // A pausa sempre tem hora para acabar: só o foco pode ficar parado.
      const time = at === null ? '' : slackTime(at)
      return state.cycle >= cycles ? t.dmFinalBreak(room, time) : t.dmBreak(room, time)
    }
    case 'warning':
      return t.dmWarning(room)
    case 'ended':
      return t.dmEnded(room, state.cycle, t.length(parts(state.focusedMs)))
  }
}

/** Chave da pausa em andamento, para o aviso de 30 segundos sair uma vez só. */
function breakKey(state: RoomState): string | null {
  const last = state.cycle >= RHYTHMS[state.rhythm].cycles
  if (state.phase !== 'break' || last || state.phaseEndsAt === null) return null
  return `${state.cycle}:${state.phaseEndsAt}`
}

/** Quando sai o aviso de que o foco volta em 30 segundos. `Infinity`: não há aviso pendente. */
export function warningAt(state: RoomState, link: SlackLink): number {
  const key = breakKey(state)
  if (key === null || link.subscribers.length === 0 || link.warned === key) return Number.POSITIVE_INFINITY
  return (state.phaseEndsAt as number) - WARNING_MS
}

export function markWarned(state: RoomState, link: SlackLink): SlackLink {
  return { ...link, warned: breakKey(state) }
}
