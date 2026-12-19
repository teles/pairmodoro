import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { cx } from './cx'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'soft' | 'inverse' | 'glass'
export type ButtonSize = 'sm' | 'md' | 'lg'

const VARIANTS: Record<ButtonVariant, string> = {
  /** A ação principal da tela. Uma por tela. */
  primary: 'bg-tomato-strong text-white shadow-cta hover:brightness-105 active:brightness-95',
  secondary: 'bg-fog text-ink hover:bg-ash',
  outline: 'border border-line bg-surface text-ink hover:bg-mist',
  soft: 'bg-tomato-tint text-tomato-ink hover:bg-tomato-soft',
  /** Botão branco para usar sobre o fundo tomate (no escuro, cor de cartão). */
  inverse: 'bg-surface text-ink shadow-sm hover:bg-cream',
  /** Botão translúcido sobre o tomate, para ações secundárias. */
  glass: 'bg-white/20 text-white hover:bg-white/30',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 text-xs gap-1.5',
  md: 'min-h-10 px-4 text-sm gap-2',
  lg: 'min-h-14 px-6 text-base gap-2.5',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: ReactNode
  trailingIcon?: ReactNode
  block?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  trailingIcon,
  block,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center rounded-md font-bold transition select-none',
        'disabled:opacity-50 disabled:shadow-none disabled:hover:brightness-100',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
      {trailingIcon}
    </button>
  )
}
