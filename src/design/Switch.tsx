import type { ButtonHTMLAttributes } from 'react'
import { cx } from './cx'

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'children'> {
  checked: boolean
  onChange: (checked: boolean) => void
}

/**
 * Interruptor liga e desliga. Ligado é tomate; desligado, cinza com contraste de 4,9:1
 * sobre o cartão. O nome vem de fora, por `aria-label` ou `aria-labelledby`.
 */
export function Switch({ checked, onChange, disabled, className, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition',
        checked ? 'bg-tomato' : 'bg-ink-mute',
        disabled && 'opacity-50',
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cx('inline-block size-5 rounded-full bg-surface shadow-sm transition', checked ? 'translate-x-5.5' : 'translate-x-0.5')}
      />
    </button>
  )
}
