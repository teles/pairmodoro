import type { ReactNode } from 'react'
import type { Reaction, RoomEvent } from '@shared/protocol'
import type { Member } from '@shared/protocol'
import type { AmbientSettings } from '../../room/ambient'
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
  /** Som ambiente de quem está olhando: a pílula do foco liga e desliga. */
  ambient: AmbientSettings
  onAmbient: (next: AmbientSettings) => void
  /** Cartão-guia da demonstração, embaixo do relógio. */
  guide?: ReactNode
  /** Cartão do fim da demonstração, logo depois da colheita. */
  finale?: ReactNode
}

export const EMOJI: Record<Reaction, string> = { thumbs_up: '👍', coffee: '☕' }
