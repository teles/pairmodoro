import { MAX_MEMBERS, RHYTHMS, type AvatarColor, type Phase, type RhythmId, type RoomState } from './protocol.ts'
import { remainingMs } from './timer.ts'

/** Corpo de `GET /api/rooms/{slug}`. Espelha o schema `RoomPreview` do OpenAPI. */
export interface RoomPreview {
  slug: string
  name: string
  rhythm: RhythmId
  phase: Phase
  cycle: number
  cycles: number
  phaseEndsAt: number | null
  paused: boolean
  /** Nome de quem pausou o foco. Nulo sem pausa, ou se a pessoa já saiu da sala. */
  pausedBy: string | null
  /** Tempo que falta na fase, já descontada a pausa. Na antessala, a duração do primeiro foco. */
  remainingMs: number
  now: number
  goal: string
  members: { name: string; color: AvatarColor; admin: boolean; connected: boolean }[]
  capacity: number
  full: boolean
  /** Tomates na cesta da sala. */
  harvest: number
  /** Tomates colhidos no foco que acabou de terminar. Só na pausa logo depois dele; nulo no resto. */
  lastHarvest: number | null
  /** A sala ainda está vazia e o primeiro foco começa quando a primeira pessoa entrar. */
  startsOnJoin: boolean
}

/** O que quem ainda não entrou pode ver: nada de ids, tarefas ou chat. */
export function toPreview(state: RoomState, now: number): RoomPreview {
  const pauser = state.paused ? state.members.find((member) => member.id === state.paused?.by) : undefined
  return {
    slug: state.slug,
    name: state.name,
    rhythm: state.rhythm,
    phase: state.phase,
    cycle: state.cycle,
    cycles: RHYTHMS[state.rhythm].cycles,
    phaseEndsAt: state.phaseEndsAt,
    paused: state.paused !== null,
    pausedBy: pauser?.name ?? null,
    remainingMs: remainingMs(state, now),
    now,
    goal: state.goal,
    members: state.members.map((member) => ({
      name: member.name,
      color: member.color,
      admin: member.id === state.adminId,
      connected: member.connected,
    })),
    capacity: MAX_MEMBERS,
    full: state.members.length >= MAX_MEMBERS,
    harvest: state.harvest ?? 0,
    lastHarvest: state.lastHarvest ? state.lastHarvest.pickers.length : null,
    startsOnJoin: state.startOnJoin === true,
  }
}
