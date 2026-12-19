import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article'
  /** `plain` é o cartão branco padrão; `cream` vai sobre o fundo tomate. */
  tone?: 'plain' | 'cream'
  padding?: 'md' | 'lg'
}

export function Card({ as: Tag = 'section', tone = 'plain', padding = 'md', className, ...rest }: CardProps) {
  return (
    <Tag
      className={cx(
        'rounded-xl border',
        tone === 'plain' ? 'border-line bg-surface shadow-card' : 'border-transparent bg-cream shadow-float',
        padding === 'md' ? 'p-5 sm:p-6' : 'p-6 sm:p-8',
        className,
      )}
      {...rest}
    />
  )
}

export function CardHeader({
  title,
  aside,
  level = 2,
}: {
  title: ReactNode
  aside?: ReactNode
  level?: 2 | 3
}) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <Heading className="title text-lg sm:text-xl">{title}</Heading>
      {aside}
    </div>
  )
}
