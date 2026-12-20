import { RHYTHMS, WARNING_MS, breakMsAfter, sessionMs, type Member, type Rhythm, type RhythmId, type RoomState } from '@shared/protocol'
import { controllerId, remainingMs } from '@shared/timer'
import type { Dictionary } from '../i18n'
import { durationParts } from './time'

/** O que as telas precisam saber sobre a sala, já resolvido do ponto de vista de quem olha. */
export interface RoomView {
  state: RoomState
  me: Member
  rhythm: Rhythm
  /** Admin de verdade, mesmo sem conexão. */
  admin: Member | undefined
  /** Quem decide agora: a admin, ou quem assumiu enquanto ela está fora. */
  controller: Member | undefined
  /** Você decide sobre a sala (meta, ritmo, remover). */
  iAmController: boolean
  /** Você mexe no timer: quem decide, ou todo mundo quando o controle é de todos. */
  iControlTimer: boolean
  remaining: number
  /** Últimos 30 segundos da pausa. */
  warning: boolean
  /** O foco em andamento (ou o que acabou de terminar) é o último da sessão. */
  lastCycle: boolean
  /** A pausa em andamento é a última: quando zerar, vem o resumo. */
  finalBreak: boolean
  /** Duração da pausa que vem depois do foco atual. */
  nextBreakMs: number
}

export function buildView(state: RoomState, you: string, now: number): RoomView | null {
  const me = state.members.find((member) => member.id === you)
  if (!me) return null
  const rhythm = RHYTHMS[state.rhythm]
  const controller = state.members.find((member) => member.id === controllerId(state))
  const remaining = remainingMs(state, now)
  return {
    state,
    me,
    rhythm,
    admin: state.members.find((member) => member.id === state.adminId),
    controller,
    iAmController: controller?.id === you,
    iControlTimer: state.control === 'everyone' || controller?.id === you,
    remaining,
    warning: state.phase === 'break' && remaining <= WARNING_MS,
    lastCycle: state.cycle >= rhythm.cycles,
    finalBreak: state.phase === 'break' && state.cycle >= rhythm.cycles,
    nextBreakMs: breakMsAfter(rhythm, Math.max(state.cycle, 1)),
  }
}

/** "25 min" ou, no ritmo de demonstração, "40 s". */
export function shortDuration(ms: number, t: Dictionary): string {
  return ms >= 60_000 ? t.common.minutes(Math.round(ms / 60_000)) : t.common.seconds(Math.round(ms / 1000))
}

export function longDuration(ms: number, t: Dictionary): string {
  return t.common.duration(durationParts(ms))
}

/** Números de uma sessão já escritos, para as frases de "Sessão curta" e "Sessão longa". */
export function sessionFacts(id: RhythmId, t: Dictionary) {
  const rhythm = RHYTHMS[id]
  return {
    cycles: rhythm.cycles,
    focus: shortDuration(rhythm.focusMs, t),
    rest: shortDuration(rhythm.breakMs, t),
    finalRest: shortDuration(rhythm.finalBreakMs, t),
    total: longDuration(sessionMs(rhythm), t),
  }
}

/** "Ana (admin)", "Bruno (você)". */
export function nameWithRole(member: Member, view: RoomView, t: Dictionary): string {
  const roles: string[] = []
  if (member.id === view.me.id) roles.push(t.common.you)
  if (member.id === view.state.adminId) roles.push(t.common.admin)
  else if (member.id === view.state.actingAdminId) roles.push(t.common.actingAdmin)
  return roles.length > 0 ? `${member.name} (${roles.join(', ')})` : member.name
}

export function roomUrl(slug: string): string {
  return `${location.origin}/r/${slug}`
}

/** Texto do resumo para colar no chat da equipe. */
export function summaryText(view: RoomView, t: Dictionary): string {
  const { state } = view
  const lines = [`Pairmodoro · ${state.name}`, t.ended.title(state.cycle, longDuration(state.focusedMs, t))]
  const round = state.roundHarvest ?? 0
  if (round > 0) lines.push(t.harvest.round(round))
  if (state.goal) {
    const result =
      state.goalResult === 'reached'
        ? t.ended.reached
        : state.goalResult === 'partial'
          ? t.ended.partial
          : state.goalResult === 'later'
            ? t.ended.later
            : t.ended.summaryNoResult
    lines.push(t.ended.summaryGoal(state.goal, result))
  }
  for (const member of state.members) {
    const done = member.log.filter((entry) => entry.done).map((entry) => entry.task)
    const open = member.log.filter((entry) => !entry.done).map((entry) => entry.task)
    if (done.length === 0 && open.length === 0) continue
    lines.push('', member.name)
    if (done.length > 0) lines.push(`  ${t.ended.doneLabel}: ${unique(done).join(', ')}`)
    if (open.length > 0) lines.push(`  ${t.ended.openLabel}: ${unique(open).join(', ')}`)
  }
  return lines.join('\n')
}

export function unique(items: string[]): string[] {
  return [...new Set(items)]
}
