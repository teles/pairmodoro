import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'

const TONES = {
  /** Fundo rosado, para o apelido e o chat. */
  tint: 'rounded-md bg-tomato-tint text-ink focus:bg-surface focus:ring-2 focus:ring-tomato',
  gray: 'rounded-md bg-mist text-ink border border-line focus:bg-surface focus:ring-2 focus:ring-tomato',
  /** Campo translúcido sobre o tomate. */
  glass:
    'rounded-md bg-white/20 text-white placeholder:text-white border border-white/30 focus:bg-white/30 focus:ring-2 focus:ring-white',
  /** Cor de cartão com borda que se vê no fundo da página (3:1), para os formulários da página inicial. */
  outline: 'rounded-xl bg-surface text-ink border-2 border-field-line focus:border-tomato aria-invalid:border-tomato',
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: string
  /** Esconde o rótulo visualmente, mas mantém para leitores de tela. */
  hideLabel?: boolean
  tone?: keyof typeof TONES
  size?: 'md' | 'lg'
  hint?: ReactNode
  error?: ReactNode
  labelClassName?: string
}

export function TextField({
  label,
  hideLabel,
  tone = 'gray',
  size = 'md',
  hint,
  error,
  className,
  labelClassName,
  id,
  ...rest
}: TextFieldProps) {
  const auto = useId()
  const inputId = id ?? auto
  const noteId = `${inputId}-note`
  const note = error ?? hint
  return (
    <div className={cx('min-w-0', className)}>
      <label
        htmlFor={inputId}
        className={cx(hideLabel ? 'sr-only' : 'mb-1.5 block text-sm font-bold', labelClassName)}
      >
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={cx(
          'block w-full min-w-0 px-4 outline-none transition',
          size === 'md' ? 'h-11 text-sm' : 'h-12 text-base',
          TONES[tone],
        )}
        {...rest}
      />
      {note && (
        <p
          id={noteId}
          role={error ? 'alert' : undefined}
          className={cx('mt-1.5 text-xs font-semibold', error ? 'text-tomato-ink' : 'text-ink-soft')}
        >
          {note}
        </p>
      )}
    </div>
  )
}
