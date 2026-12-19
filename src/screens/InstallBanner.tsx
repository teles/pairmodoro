import { MonitorDown, Smartphone, X } from 'lucide-react'
import { useState } from 'react'
import { Button, cx } from '../design'
import { useT } from '../i18n'
import { useInstall } from './useInstall'

const DISMISSED = 'pairmodoro:install-dismissed'

function coarsePointer(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

/** Faixa discreta da página inicial para instalar o app. Some de vez se a pessoa dispensar. */
export function InstallBanner({ className }: { className?: string }) {
  const t = useT()
  const { mode, start, guide } = useInstall()
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED) === '1'
    } catch {
      return false
    }
  })
  if (mode === 'none' || dismissed) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISSED, '1')
    } catch {
      // Sem armazenamento: some só até recarregar.
    }
  }

  // No computador o app abre numa janela própria; no celular, pelo ícone e em tela cheia.
  const mobile = mode === 'ios' || mode === 'manual' || coarsePointer()
  const Icon = mobile ? Smartphone : MonitorDown

  return (
    <div className={cx('on-surface flex items-center gap-3 rounded-lg border border-line bg-surface p-4 text-ink shadow-float', className)}>
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-md bg-tomato-tint text-tomato-ink">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold">{mobile ? t.install.titleMobile : t.install.titleDesktop}</p>
        <p className="mt-0.5 text-xs text-ink-soft">
          {mode === 'ios' ? t.install.noteIos : mobile ? t.install.note : t.install.noteDesktop}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={start}>
        {t.install.button}
      </Button>
      <button
        type="button"
        aria-label={t.install.dismiss}
        onClick={dismiss}
        className="-mr-1 grid size-8 shrink-0 place-items-center rounded-md text-ink-soft transition hover:bg-mist hover:text-ink"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      {guide}
    </div>
  )
}
