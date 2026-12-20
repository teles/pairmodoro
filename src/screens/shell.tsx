import { Check, ChevronDown, Globe, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'wouter'
import { cx, Logo, THEME_CHOICES, usePopover, useThemeChoice, type ThemeChoice } from '../design'
import { DICTIONARIES, LOCALES, useI18n, type Locale } from '../i18n'

const SHORT: Record<Locale, string> = { 'pt-BR': 'PT', en: 'EN', es: 'ES' }

interface Choice<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  /** Idioma do rótulo, quando ele não é o da tela (o nome de cada idioma). */
  lang?: string
}

interface ChoiceMenuProps<T extends string> {
  /** Nome do menu, como "Tema". */
  label: string
  /** Nome do botão, com a escolha atual: "Tema: Sistema". */
  buttonLabel: string
  /** O que aparece no botão. */
  button: ReactNode
  value: T
  choices: Choice<T>[]
  onChoose: (value: T) => void
}

/** Botão do cabeçalho que abre uma lista de opções, uma delas marcada (tema, idioma). */
function ChoiceMenu<T extends string>({ label, buttonLabel, button, value, choices, onChoose }: ChoiceMenuProps<T>) {
  const { open, setOpen, close, root, trigger } = usePopover()
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()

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
        aria-label={buttonLabel}
        onClick={() => setOpen(!open)}
        className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-line px-2.5 text-sm font-bold text-ink transition hover:bg-mist"
      >
        {button}
      </button>
      {open && (
        <div
          ref={menu}
          id={`${id}-menu`}
          role="menu"
          aria-label={label}
          onKeyDown={move}
          className="absolute top-full right-0 z-40 mt-2 w-44 rounded-lg border border-line bg-surface p-1.5 text-ink shadow-float"
        >
          {choices.map((choice) => {
            const Icon = choice.icon
            const checked = choice.value === value
            return (
              <button
                key={choice.value}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                lang={choice.lang}
                onClick={() => {
                  onChoose(choice.value)
                  close()
                }}
                className={cx(
                  'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-bold transition',
                  checked ? 'bg-tomato-tint text-tomato-ink' : 'hover:bg-mist',
                )}
              >
                {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
                <span className="flex-1">{choice.label}</span>
                {checked && <Check className="size-4 shrink-0" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Botão de idioma ("PT") com o menu dos três. Cada idioma aparece escrito nele mesmo. */
export function LanguageMenu() {
  const { locale, setLocale, t } = useI18n()
  return (
    <ChoiceMenu<Locale>
      label={t.common.language}
      buttonLabel={`${t.common.language}: ${DICTIONARIES[locale].meta.languageName}`}
      button={
        <>
          <Globe className="size-[18px]" aria-hidden="true" />
          {SHORT[locale]}
          <ChevronDown className="size-3.5 text-ink-soft" aria-hidden="true" />
        </>
      }
      value={locale}
      choices={LOCALES.map((code) => ({ value: code, label: DICTIONARIES[code].meta.languageName, lang: code }))}
      onChoose={setLocale}
    />
  )
}

const THEME_ICON: Record<ThemeChoice, LucideIcon> = { light: Sun, dark: Moon, system: Monitor }

/** Botão de tema (claro, escuro ou o do sistema) com o menu que ele abre. Dentro da sala, o tema fica em Ajustes. */
export function ThemeMenu() {
  const { t } = useI18n()
  const [choice, setChoice] = useThemeChoice()
  const Icon = THEME_ICON[choice]
  return (
    <ChoiceMenu<ThemeChoice>
      label={t.common.theme}
      buttonLabel={`${t.common.theme}: ${t.common.themeOption[choice]}`}
      button={<Icon className="size-5" aria-hidden="true" />}
      value={choice}
      choices={THEME_CHOICES.map((option) => ({ value: option, label: t.common.themeOption[option], icon: THEME_ICON[option] }))}
      onChoose={setChoice}
    />
  )
}

/**
 * Cabeçalho das telas de fora da sala: logo, idioma e tema. No computador, na largura da
 * página inicial. `actions` entra antes do idioma, como o "Instalar app" de quem já usou.
 */
export function SiteHeader({ actions }: { actions?: ReactNode } = {}) {
  const { t } = useI18n()
  return (
    <header className="mx-auto flex w-full max-w-[30rem] items-center justify-between gap-4 px-4 pt-3 pb-2 lg:max-w-6xl lg:px-8 lg:pt-5 lg:pb-4">
      <Link href="/" aria-label={t.common.home} className="rounded-md">
        <Logo />
      </Link>
      <div className="flex items-center gap-2">
        {actions}
        <LanguageMenu />
        <ThemeMenu />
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
