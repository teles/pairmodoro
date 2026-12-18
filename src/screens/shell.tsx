import { Fragment, type ReactNode } from 'react'
import { Link } from 'wouter'
import { cx, Logo } from '../design'
import { DICTIONARIES, LOCALES, useI18n, type Locale } from '../i18n'

const SHORT: Record<Locale, string> = { 'pt-BR': 'PT', en: 'EN', es: 'ES' }

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n()
  return (
    <nav aria-label={t.common.language} className="flex items-center gap-0.5 text-sm font-bold">
      {LOCALES.map((code, index) => (
        <Fragment key={code}>
          {index > 0 && (
            <span aria-hidden="true" className="text-ash">
              /
            </span>
          )}
          <button
            type="button"
            lang={code}
            aria-current={code === locale ? 'true' : undefined}
            onClick={() => setLocale(code)}
            className={cx(
              'rounded-sm px-2 py-1.5 transition',
              code === locale ? 'text-tomato-ink' : 'text-ink-soft hover:text-ink',
            )}
          >
            <span className="sm:hidden" aria-hidden="true">
              {SHORT[code]}
            </span>
            <span className="max-sm:sr-only">{DICTIONARIES[code].meta.languageName}</span>
          </button>
        </Fragment>
      ))}
    </nav>
  )
}

/** Cabeçalho das telas de fora da sala: logo e troca de idioma. */
export function SiteHeader() {
  const { t } = useI18n()
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label={t.common.home} className="rounded-md">
          <Logo />
        </Link>
        <LanguageSwitcher />
      </div>
    </header>
  )
}

/** Tela com um cartão no centro: antessala, sala cheia, sala expirada. */
export function CenteredPage({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="grid flex-1 place-items-center px-4 py-10">
        <div className="w-full max-w-md">
          {children}
          {footer && <p className="mt-5 text-center text-xs font-semibold text-ink-soft">{footer}</p>}
        </div>
      </main>
    </div>
  )
}
