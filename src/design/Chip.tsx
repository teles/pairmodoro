import type { ReactNode } from 'react'
import { cx } from './cx'

export type ChipTone = 'tomato' | 'solid' | 'go' | 'break' | 'neutral' | 'white'

const TONES: Record<ChipTone, string> = {
  tomato: 'bg-tomato-tint text-tomato-ink',
  solid: 'bg-tomato-strong text-white',
  go: 'bg-go-soft text-go-ink',
  break: 'bg-break-soft text-break-ink',
  neutral: 'bg-fog text-ink-soft',
  white: 'bg-surface text-ink',
}

const DOTS = {
  tomato: 'bg-tomato',
  go: 'bg-go',
  break: 'bg-break',
  neutral: 'bg-ink-mute',
  white: 'bg-white',
}

export interface ChipProps {
  tone?: ChipTone
  /** Bolinha de status antes do texto. */
  dot?: keyof typeof DOTS
  icon?: ReactNode
  size?: 'sm' | 'md'
  className?: string
  children: ReactNode
}

export function Chip({ tone = 'neutral', dot, icon, size = 'sm', className, children }: ChipProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full font-bold whitespace-nowrap',
        size === 'sm' ? 'px-2.5 py-1 text-[11px] leading-none' : 'px-3 py-1.5 text-xs leading-none',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className={cx('size-1.5 rounded-full', DOTS[dot])} />}
      {icon}
      {children}
    </span>
  )
}
