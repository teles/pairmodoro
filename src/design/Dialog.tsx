import { useEffect, useId, useRef, type ReactNode } from 'react'
import { cx } from './cx'
import { useScrollLock } from './scrollLock'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  children?: ReactNode
  /** Botões, com a ação principal por último. */
  actions?: ReactNode
  /** No celular, sobe de baixo ocupando a largura da tela; no computador, fica no meio. */
  sheet?: boolean
}

/**
 * Diálogo modal sobre o `<dialog>` nativo: foco preso e Esc para fechar já vêm do navegador.
 * A página atrás fica travada e embaçada (`dialog::backdrop` em index.css).
 */
export function Dialog({ open, onClose, title, children, actions, sheet = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // O <dialog> nativo prende o foco, mas não a rolagem: no celular o fundo rolava junto.
  useScrollLock(open)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // Clique fora do conteúdo cai no próprio <dialog>.
        if (event.target === ref.current) onClose()
      }}
      className={cx(
        'overscroll-contain bg-surface p-0 text-ink shadow-float open:animate-pop',
        sheet
          ? 'mx-0 mt-auto mb-0 max-h-[92dvh] w-full max-w-none rounded-t-3xl sm:m-auto sm:w-[min(92vw,27rem)] sm:rounded-xl'
          : 'm-auto w-[min(92vw,27rem)] rounded-xl',
      )}
    >
      {open && (
        <div className={cx('p-6', sheet && 'pb-[max(1.5rem,env(safe-area-inset-bottom))]')}>
          {sheet && <span aria-hidden="true" className="mx-auto -mt-2 mb-4 block h-1 w-10 rounded-full bg-tomato-soft sm:hidden" />}
          <h2 id={titleId} className="title text-xl">
            {title}
          </h2>
          {children && <div className="mt-3 text-sm text-ink-soft">{children}</div>}
          {actions && <div className="mt-6 flex flex-wrap justify-end gap-2">{actions}</div>}
        </div>
      )}
    </dialog>
  )
}
