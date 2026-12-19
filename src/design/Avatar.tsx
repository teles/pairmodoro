import type { AvatarColor } from '@shared/protocol'
import { AVATAR_BACKGROUNDS, initialOf } from './avatarColors'
import { cx } from './cx'

const SIZES = {
  sm: 'size-7 text-xs',
  md: 'size-9 text-sm',
  lg: 'size-11 text-base',
}

export interface AvatarProps {
  name: string
  color: AvatarColor
  size?: keyof typeof SIZES
  /** Aro branco, para avatares empilhados ou sobre o tomate. */
  ring?: boolean
  dimmed?: boolean
  className?: string
}

/** Círculo de cor sólida com a inicial em branco. A cor é da pessoa, não do papel. */
export function Avatar({ name, color, size = 'md', ring, dimmed, className }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-grid shrink-0 place-items-center rounded-full font-bold text-white',
        AVATAR_BACKGROUNDS[color],
        SIZES[size],
        ring && 'ring-2 ring-surface',
        dimmed && 'opacity-40',
        className,
      )}
    >
      {initialOf(name)}
    </span>
  )
}

export function AvatarStack({
  people,
  size = 'md',
}: {
  people: { name: string; color: AvatarColor }[]
  size?: keyof typeof SIZES
}) {
  return (
    <span className="inline-flex -space-x-2">
      {people.map((person, index) => (
        <Avatar key={index} name={person.name} color={person.color} size={size} ring />
      ))}
    </span>
  )
}
