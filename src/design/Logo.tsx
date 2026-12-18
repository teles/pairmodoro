import { cx } from './cx'

export interface LogoProps {
  /** `tomato` para fundos claros; `white` para o fundo tomate. */
  tone?: 'tomato' | 'white'
  /** Esconde o nome em telas estreitas. */
  compact?: boolean
  className?: string
}

/** As três folhas no topo do quadrado. O mesmo desenho está em public/favicon.svg. */
const LEAVES =
  'M16.8 2.4C17.4-1.4 21.6-3.4 27-2.4 26.4 1.8 22.4 3.8 16.8 2.4ZM15.2 2.4C14.6-1.4 10.4-3.4 5-2.4 5.6 1.8 9.6 3.8 15.2 2.4ZM16 2.8C13.6.4 13.8-3 16-5.4 18.2-3 18.4.4 16 2.8Z'

/**
 * O tomate-relógio: quadrado arredondado com um mostrador e as folhas verdes no topo,
 * seguido do nome em negrito. As folhas passam da caixa de 32 px para cima, sem ocupar
 * espaço no layout.
 */
export function Logo({ tone = 'tomato', compact, className }: LogoProps) {
  const onTomato = tone === 'white'
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-8 shrink-0 overflow-visible">
        <rect width="32" height="32" rx="8" className={onTomato ? 'fill-white' : 'fill-tomato'} />
        <g
          fill="none"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={onTomato ? 'stroke-tomato' : 'stroke-white'}
        >
          <circle cx="16" cy="17" r="8" />
          <path d="M16 12.4V17l3.1 2" />
        </g>
        {/* Verde sobre tomate quase não se distingue: ali as folhas ganham um contorno branco. */}
        {onTomato && <path d={LEAVES} strokeWidth="3.6" strokeLinejoin="round" className="fill-white stroke-white" />}
        <path d={LEAVES} className="fill-leaf" />
      </svg>
      <span
        className={cx(
          'text-lg font-extrabold tracking-tight',
          onTomato ? 'text-white' : 'text-tomato',
          compact && 'max-sm:sr-only',
        )}
      >
        Pairmodoro
      </span>
    </span>
  )
}
