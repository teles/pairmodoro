import { cx } from './cx'
import { LEAF, TOMATO } from './Logo'

export interface TomatoProps {
  /** De 0 (verde) a 1 (maduro). O tomate da cesta é maduro; o do foco em andamento vai amadurecendo. */
  ripeness?: number
  className?: string
}

/** Verde de tomate ainda no pé: mais claro que a folha, para o fruto não sumir no cabo. */
const UNRIPE = '#8bb84a'

/**
 * Um tomate só, com o mesmo contorno e as mesmas folhas do logo. Sempre decorativo: quem
 * usa diz em texto quantos são.
 */
export function Tomato({ ripeness = 1, className }: TomatoProps) {
  const ripe = Math.round(Math.min(1, Math.max(0, ripeness)) * 100)
  const fill = ripe >= 100 ? 'var(--color-tomato)' : `color-mix(in oklab, var(--color-tomato) ${ripe}%, ${UNRIPE})`
  return (
    <svg viewBox="10 22 100 92" aria-hidden="true" className={cx('shrink-0', className)}>
      <path d={TOMATO} style={{ fill }} />
      <g className="text-leaf" fill="currentColor">
        <rect x="57.4" y="28" width="5.2" height="16" rx="2.6" />
        <path d={LEAF} transform="translate(60 43) rotate(-155) scale(1.05)" />
        <path d={LEAF} transform="translate(60 43) rotate(-25) scale(1.05)" />
      </g>
    </svg>
  )
}
