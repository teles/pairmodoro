/**
 * O que a tela da sala precisa ler do estado: quem manda no timer e quanto falta. Fica fora
 * de `room.ts` para o site baixar só isto; as regras inteiras vão só para quem roda a sala
 * (o Durable Object, a demonstração e os testes). `room.ts` reexporta tudo daqui.
 */
import { RHYTHMS, breakMsAfter, type RoomState } from './protocol.ts'

/** Quem toma as decisões do timer agora. */
export function controllerId(state: RoomState): string | null {
  return state.actingAdminId ?? state.adminId
}

export function canControl(state: RoomState, memberId: string): boolean {
  if (!state.members.some((member) => member.id === memberId)) return false
  return state.control === 'everyone' || controllerId(state) === memberId
}

export function isController(state: RoomState, memberId: string): boolean {
  return controllerId(state) === memberId
}

/** Tempo que falta na fase, já considerando o foco pausado. */
export function remainingMs(state: RoomState, now: number): number {
  if (state.paused) return state.paused.remainingMs
  if (state.phaseEndsAt === null) {
    return state.phase === 'lobby' ? RHYTHMS[state.rhythm].focusMs : 0
  }
  return Math.max(0, state.phaseEndsAt - now)
}

export function phaseDurationMs(state: RoomState): number {
  const rhythm = RHYTHMS[state.rhythm]
  if (state.phase === 'break') {
    const planned = breakMsAfter(rhythm, state.cycle)
    // A pausa pode ter sido esticada: usa o intervalo real quando ele é maior.
    if (state.phaseStartedAt !== null && state.phaseEndsAt !== null) {
      return Math.max(planned, state.phaseEndsAt - state.phaseStartedAt)
    }
    return planned
  }
  return rhythm.focusMs
}
