import { Ellipsis } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Member } from '@shared/protocol'
import { Avatar, Chip, cx } from '../../design'
import { useT } from '../../i18n'
import type { RoomView } from '../../room/view'
import { EMOJI, type ActiveReaction } from './context'

export interface PersonRowProps {
  member: Member
  view: RoomView
  /** Segunda linha: a tarefa, ou o que a pessoa está fazendo. */
  detail?: ReactNode
  status: ReactNode
  /** `tile` é a linha em cartão (antes e foco); `plain`, a linha simples da pausa. */
  variant?: 'tile' | 'plain'
  tone?: 'mist' | 'white'
  reactions?: ActiveReaction[]
  onMember?: (member: Member) => void
}

/** Uma pessoa da sala: avatar, nome com o papel, tarefa e status. */
export function PersonRow({
  member,
  view,
  detail,
  status,
  variant = 'tile',
  tone = 'mist',
  reactions = [],
  onMember,
}: PersonRowProps) {
  const t = useT()
  const isMe = member.id === view.me.id
  const isAdmin = member.id === view.state.adminId
  const isActing = member.id === view.state.actingAdminId
  const mine = reactions.filter((reaction) => reaction.memberId === member.id)
  const canManage = view.iAmController && !isMe && onMember

  return (
    <li
      className={cx(
        'flex items-center gap-3',
        variant === 'tile' && 'rounded-lg border border-line px-3 py-3',
        variant === 'tile' && (tone === 'mist' ? 'bg-mist' : 'bg-surface'),
        variant === 'plain' && 'border-b border-line py-3 last:border-b-0',
      )}
    >
      <span className="relative shrink-0">
        <Avatar name={member.name} color={member.color} dimmed={!member.connected} />
        {mine.map((reaction) => (
          <span
            key={reaction.id}
            aria-hidden="true"
            className="pointer-events-none absolute -top-3 -right-2 animate-rise text-xl"
          >
            {EMOJI[reaction.emoji]}
          </span>
        ))}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold">
          <span className="truncate">{member.name}</span>
          {isAdmin && <Chip tone="solid">{t.common.admin}</Chip>}
          {isActing && <Chip tone="neutral">{t.common.actingAdmin}</Chip>}
          {isMe && <Chip tone="neutral">{t.common.you}</Chip>}
        </p>
        {detail && <div className="mt-0.5 text-sm break-words text-ink-soft">{detail}</div>}
      </div>
      <span className="shrink-0">{status}</span>
      {canManage && (
        <button
          type="button"
          aria-label={t.room.member.options(member.name)}
          onClick={() => onMember(member)}
          className="-mr-1 grid size-8 shrink-0 place-items-center rounded-md text-ink-soft transition hover:bg-ash"
        >
          <Ellipsis className="size-4" aria-hidden="true" />
        </button>
      )}
    </li>
  )
}
