import { useEffect, useId, useRef, type ReactNode } from 'react'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  children?: ReactNode
  /** Botões, com a ação principal por último. */
  actions?: ReactNode
}

/** Diálogo modal sobre o `<dialog>` nativo: foco preso e Esc para fechar já vêm do navegador. */
export function Dialog({ open, onClose, title, children, actions }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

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
      className="m-auto w-[min(92vw,27rem)] rounded-xl bg-surface p-0 text-ink shadow-float open:animate-pop"
    >
      {open && (
        <div className="p-6">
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
