import type { ReactNode } from 'react'
import { cx } from './cx'

export interface TimerRingProps {
  /** Fração já percorrida da fase, de 0 a 1. */
  progress: number
  /** Relógio parado: o anel fica apagado. */
  paused?: boolean
  children: ReactNode
  className?: string
}

const RADIUS = 46
const LENGTH = 2 * Math.PI * RADIUS

/** Anel branco sobre o tomate, com os dígitos no centro. */
export function TimerRing({ progress, paused, children, className }: TimerRingProps) {
  const done = Math.min(1, Math.max(0, progress))
  return (
    <div className={cx('relative grid aspect-square place-items-center', className)}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={RADIUS} fill="none" stroke="white" strokeOpacity="0.28" strokeWidth="2.6" />
        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          stroke="white"
          strokeOpacity={paused ? 0.5 : 1}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * done}
          className="transition-[stroke-dashoffset] duration-500 ease-linear"
        />
      </svg>
      <div className="relative">{children}</div>
    </div>
  )
}
