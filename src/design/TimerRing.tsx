import type { ReactNode } from 'react'
import { cx } from './cx'

export interface TimerRingProps {
  /** Fração já percorrida da fase, de 0 a 1. */
  progress: number
  /** Relógio parado: o anel fica apagado. */
  paused?: boolean
  /** Branco sobre o fundo tomate; tomate sobre fundo escuro ou claro. */
  tone?: 'white' | 'tomato'
  children: ReactNode
  className?: string
}

const RADIUS = 46
const LENGTH = 2 * Math.PI * RADIUS

/** Anel do relógio, com os dígitos no centro: branco sobre o tomate ou tomate sobre fundo neutro. */
export function TimerRing({ progress, paused, tone = 'white', children, className }: TimerRingProps) {
  const done = Math.min(1, Math.max(0, progress))
  const white = tone === 'white'
  return (
    <div className={cx('relative grid aspect-square place-items-center', className)}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          strokeOpacity={white ? 0.28 : 1}
          strokeWidth="2.6"
          className={white ? 'stroke-white' : 'stroke-ash'}
        />
        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          strokeOpacity={paused ? 0.5 : 1}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * done}
          className={cx('transition-[stroke-dashoffset] duration-500 ease-linear', white ? 'stroke-white' : 'stroke-tomato')}
        />
      </svg>
      <div className="relative">{children}</div>
    </div>
  )
}
