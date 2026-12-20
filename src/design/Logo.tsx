import { cx } from './cx'

export interface LogoProps {
  /** `tomato` para os fundos do tema (claro ou escuro); `white` para o fundo tomate. */
  tone?: 'tomato' | 'white'
  /** Esconde o nome em telas estreitas. */
  compact?: boolean
  className?: string
}

/** O contorno de um tomate, desenhado numa caixa de 120. */
export const TOMATO = 'M60 41C83 35 106 46 106 72C106 97 87 110 60 110C33 110 14 97 14 72C14 46 37 35 60 41Z'
/** Uma folha: um losango de pontas finas, deitado, que começa no ponto 0,0. */
export const LEAF = 'M0 0C8 -8.5 21 -8.5 29 0C21 8.5 8 8.5 0 0Z'
/** As quatro folhas saem do mesmo ponto, entre os dois tomates. */
const LEAVES = [
  { rotate: -150, scale: 0.9 },
  { rotate: -30, scale: 0.9 },
  { rotate: 165, scale: 1.05 },
  { rotate: 15, scale: 1.05 },
]

/** Cabo e folhas, a parte verde do desenho. */
function Sprout({ className, outline }: { className: string; outline?: boolean }) {
  // Com `outline`, um traço grosso em volta separa o verde do fundo tomate.
  const stroke = outline ? { stroke: 'currentColor', strokeWidth: 7, strokeLinejoin: 'round' as const } : {}
  return (
    <g className={className} fill="currentColor" {...stroke}>
      <rect x="57.4" y="26" width="5.2" height="20" rx="2.6" />
      {LEAVES.map(({ rotate, scale }) => (
        <path key={rotate} d={LEAF} transform={`translate(60 45) rotate(${rotate}) scale(${scale})`} />
      ))}
    </g>
  )
}

/**
 * O par de tomates com uma folha em comum, seguido do nome em Bricolage: "Pair" na cor
 * do texto do tema e "modoro" sempre tomate. Sobre o fundo tomate, tudo fica branco,
 * menos as folhas. O mesmo desenho está nos ícones do app (scripts/app-icons.html); no
 * favicon, pequeno demais para o par, fica um tomate só.
 */
export function Logo({ tone = 'tomato', compact, className }: LogoProps) {
  const onTomato = tone === 'white'
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      {/* A caixa corta a margem vazia do desenho de 120: o par fica com a altura do nome. */}
      <svg viewBox="6 24 108 70" aria-hidden="true" className="h-6 w-[37px] shrink-0 overflow-visible">
        {onTomato && <Sprout className="text-white" outline />}
        {[33.5, 86.5].map((x) => (
          <path
            key={x}
            d={TOMATO}
            transform={`translate(${x} 73) scale(0.565) translate(-60 -75)`}
            className={onTomato ? 'fill-white' : 'fill-tomato'}
          />
        ))}
        <Sprout className="text-leaf" />
      </svg>
      <span
        className={cx(
          'font-display text-[1.375rem] leading-none font-extrabold tracking-[-0.02em]',
          compact && 'max-sm:sr-only',
        )}
      >
        <span className={onTomato ? 'text-white' : 'text-ink'}>Pair</span>
        <span className={onTomato ? 'text-white' : 'text-tomato'}>modoro</span>
      </span>
    </span>
  )
}
