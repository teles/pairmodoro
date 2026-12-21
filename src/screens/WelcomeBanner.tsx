import { X } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../design'
import { useT } from '../i18n'
import { loadOrigin } from '../room/origin'

const DISMISSED = 'pairmodoro:welcome-dismissed'
export const REPO_URL = 'https://github.com/teles/pairmodoro'

function dismissedBefore(): boolean {
  try {
    return localStorage.getItem(DISMISSED) === '1'
  } catch {
    return false
  }
}

/**
 * Faixa fina de boas-vindas para quem chega pelo Product Hunt (`?ref=producthunt`, lido ao
 * abrir o site). Some de vez se a pessoa fechar. A demonstração já tem botão na página: aqui
 * o link é para o código.
 */
export function WelcomeBanner({ className }: { className?: string }) {
  const t = useT()
  const [show, setShow] = useState(() => loadOrigin() === 'producthunt' && !dismissedBefore())
  if (!show) return null

  const dismiss = () => {
    setShow(false)
    try {
      localStorage.setItem(DISMISSED, '1')
    } catch {
      // Sem armazenamento: some só até recarregar.
    }
  }

  return (
    <aside
      aria-label={t.welcome.label}
      className={cx('flex items-center gap-3 rounded-lg border border-tomato bg-tomato-tint py-2.5 pr-2 pl-4 text-sm text-ink', className)}
    >
      <p className="min-w-0 flex-1 leading-[1.45] text-pretty">
        <span className="font-bold">{t.welcome.productHunt}</span> {t.welcome.before}
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-tomato-ink underline underline-offset-2 hover:no-underline"
        >
          {t.welcome.openSource}
        </a>
        {t.welcome.after}
      </p>
      <button
        type="button"
        aria-label={t.welcome.dismiss}
        onClick={dismiss}
        className="grid size-8 shrink-0 place-items-center rounded-md text-ink-soft transition hover:bg-mist hover:text-ink"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </aside>
  )
}
