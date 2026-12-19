import type { ReactNode } from 'react'
import { cx } from './cx'

export interface NoticeProps {
  icon?: ReactNode
  title: ReactNode
  body?: ReactNode
  actions?: ReactNode
  /** `card` é branco; `tomato` é o aviso forte dos 30 segundos. */
  tone?: 'card' | 'tomato'
  /** `status` é anunciado com calma; `alert`, na hora. */
  role?: 'status' | 'alert'
  className?: string
}

/** Faixa de aviso no topo da sala: pedidos, reconexão, admin sem conexão. */
export function Notice({ icon, title, body, actions, tone = 'card', role = 'status', className }: NoticeProps) {
  return (
    <div
      role={role}
      className={cx(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl px-4 py-3 sm:px-5',
        tone === 'card' ? 'border border-line bg-surface text-ink shadow-card' : 'bg-tomato-strong text-white shadow-cta',
        className,
      )}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1 basis-48">
        <p className={cx('font-bold', tone === 'tomato' ? 'text-base sm:text-lg' : 'text-sm')}>{title}</p>
        {body && <p className="mt-0.5 text-xs text-ink-soft">{body}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  )
}
