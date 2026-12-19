import type { Reaction, RoomEvent } from '@shared/protocol'
import type { Member } from '@shared/protocol'
import type { NotifyStatus } from '../../room/notify'
import type { RoomView } from '../../room/view'

export interface ActiveReaction {
  id: number
  memberId: string
  emoji: Reaction
}

/** O que cada fase da sala recebe para desenhar e agir. */
export interface PhaseProps {
  view: RoomView
  send: (event: RoomEvent) => void
  /** Sem conexão: os controles ficam desligados até voltar. */
  offline: boolean
  reactions: ActiveReaction[]
  /** Abre as opções de uma pessoa (passar o controle, remover). */
  onMember: (member: Member) => void
  /** Pede confirmação antes de encerrar a sessão para todos. */
  onEnd: () => void
  shareUrl: string
  /** Avisos do navegador no fim do foco e da pausa. */
  notify: NotifyStatus
  onToggleNotify: () => void
}

export const EMOJI: Record<Reaction, string> = { thumbs_up: '👍', coffee: '☕' }
