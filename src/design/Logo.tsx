import { Timer } from 'lucide-react'
import { cx } from './cx'

export interface LogoProps {
  /** `tomato` para fundos claros; `white` para o fundo tomate. */
  tone?: 'tomato' | 'white'
  /** Esconde o nome em telas estreitas. */
  compact?: boolean
  className?: string
}

/** Quadrado arredondado com o ícone do timer, seguido do nome em negrito. */
export function Logo({ tone = 'tomato', compact, className }: LogoProps) {
  const onTomato = tone === 'white'
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <span
        aria-hidden="true"
        className={cx(
          'grid size-8 shrink-0 place-items-center rounded-md',
          onTomato ? 'bg-white text-tomato' : 'bg-tomato text-white',
        )}
      >
        <Timer className="size-[18px]" strokeWidth={2.4} />
      </span>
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
