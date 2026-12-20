import type { KeyboardEvent, ReactNode } from 'react'
import { cx } from './cx'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
}

export interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: SegmentedOption<T>[]
  onChange?: (value: T) => void
  /** Só mostra a escolha, sem deixar trocar. */
  readOnly?: boolean
  size?: 'md' | 'lg'
  /** Quebra as opções em duas colunas, para rótulos longos num espaço estreito. */
  columns?: 2
  className?: string
}

/**
 * Seletor retangular de opções (ritmo, quem controla o timer).
 * A opção escolhida é tomate-forte com texto branco; as outras, cinza claro.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  readOnly,
  size = 'md',
  columns,
  className,
}: SegmentedProps<T>) {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (readOnly) return
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const index = options.findIndex((option) => option.value === value)
    const next = options[(index + step + options.length) % options.length]
    onChange?.(next.value)
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    buttons[options.indexOf(next)]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-readonly={readOnly || undefined}
      onKeyDown={move}
      // Colunas iguais por classe, sem `style`: a política de segurança do site proíbe estilos embutidos.
      // Em duas colunas com número ímpar de opções, a última ocupa a linha inteira.
      className={cx(
        'grid gap-2',
        columns === 2 ? 'grid-cols-2 [&>:last-child:nth-child(odd)]:col-span-2' : 'auto-cols-fr grid-flow-col',
        className,
      )}
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-disabled={readOnly || undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => !readOnly && onChange?.(option.value)}
            className={cx(
              'rounded-md px-3 text-center font-bold transition',
              size === 'md' ? 'min-h-10 text-sm' : 'min-h-12 py-2 text-sm',
              selected ? 'bg-tomato-strong text-white shadow-cta' : 'bg-fog text-ink',
              !readOnly && !selected && 'hover:bg-ash',
              readOnly && 'cursor-default',
              readOnly && !selected && 'opacity-60',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
