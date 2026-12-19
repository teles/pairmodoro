import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'wouter'
import { cx, Logo, THEME_CHOICES, usePopover, useThemeChoice, type ThemeChoice } from '../design'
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

const THEME_ICON: Record<ThemeChoice, LucideIcon> = { light: Sun, dark: Moon, system: Monitor }

/** Botão de tema (claro, escuro ou o do sistema) com o menu que ele abre. Dentro da sala, o tema fica em Ajustes. */
export function ThemeMenu() {
  const { t } = useI18n()
  const [choice, setChoice] = useThemeChoice()
  const { open, setOpen, close, root, trigger } = usePopover()
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()
  const Icon = THEME_ICON[choice]

  // Ao abrir, o foco vai para a opção marcada.
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
  }, [open])

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') return close(false)
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
    const index = items.indexOf(document.activeElement as HTMLElement)
    const next =
      event.key === 'ArrowDown' ? (index + 1) % items.length
      : event.key === 'ArrowUp' ? (index - 1 + items.length) % items.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
      : -1
    if (next < 0) return
    event.preventDefault()
    items[next]?.focus()
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-label={`${t.common.theme}: ${t.common.themeOption[choice]}`}
        onClick={() => setOpen(!open)}
        className="grid size-9 place-items-center rounded-md border border-line text-ink-soft transition hover:bg-mist hover:text-ink"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={menu}
          id={`${id}-menu`}
          role="menu"
          aria-label={t.common.theme}
          onKeyDown={move}
          className="absolute top-full right-0 z-40 mt-2 w-44 rounded-lg border border-line bg-surface p-1.5 text-ink shadow-float"
        >
          {THEME_CHOICES.map((option) => {
            const OptionIcon = THEME_ICON[option]
            const checked = option === choice
            return (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                onClick={() => {
                  setChoice(option)
                  close()
                }}
                className={cx(
                  'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-bold transition',
                  checked ? 'bg-tomato-tint text-tomato-ink' : 'hover:bg-mist',
                )}
              >
                <OptionIcon className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{t.common.themeOption[option]}</span>
                {checked && <Check className="size-4 shrink-0" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Cabeçalho das telas de fora da sala: logo, troca de idioma e de tema. */
export function SiteHeader() {
  const { t } = useI18n()
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label={t.common.home} className="rounded-md">
          <Logo />
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-3">
          <LanguageSwitcher />
          <ThemeMenu />
        </div>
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
