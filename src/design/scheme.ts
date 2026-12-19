import { useSyncExternalStore } from 'react'

/**
 * Tema: claro, escuro ou o do sistema (o padrão). A escolha fica no navegador e vira o
 * atributo `data-theme` do <html>; sem o atributo, vale a preferência do sistema.
 * `public/theme.js` aplica a escolha antes da primeira pintura, para a tela não piscar.
 */
export type ThemeChoice = 'light' | 'dark' | 'system'

export const THEME_CHOICES: ThemeChoice[] = ['light', 'dark', 'system']

const STORAGE = 'pairmodoro:theme'
const QUERY = '(prefers-color-scheme: dark)'
/** Cor da barra do navegador em cada tema, igual às de index.html. */
const BAR = { light: '#F4442E', dark: '#1A1210' }

const listeners = new Set<() => void>()

function media(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null
}

export function themeChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(STORAGE)
    return stored === 'light' || stored === 'dark' ? stored : 'system'
  } catch {
    return 'system'
  }
}

/** Põe no <html> o tema escolhido e acerta a cor da barra do navegador. */
export function applyTheme(choice: ThemeChoice = themeChoice()): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (choice === 'system') delete root.dataset.theme
  else root.dataset.theme = choice
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = (meta.getAttribute('media') ?? '').includes('dark') ? BAR.dark : BAR.light
    meta.content = choice === 'system' ? own : BAR[choice]
  }
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(STORAGE)
    else localStorage.setItem(STORAGE, choice)
  } catch {
    // Sem armazenamento: o tema vale só até recarregar.
  }
  applyTheme(choice)
  for (const listener of listeners) listener()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  const list = media()
  list?.addEventListener('change', onChange)
  // Outra aba trocou o tema: esta acompanha.
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key !== STORAGE) return
    applyTheme()
    onChange()
  }
  window.addEventListener('storage', fromOtherTab)
  return () => {
    listeners.delete(onChange)
    list?.removeEventListener('change', onChange)
    window.removeEventListener('storage', fromOtherTab)
  }
}

export function useThemeChoice(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const choice = useSyncExternalStore(subscribe, themeChoice, () => 'system' as const)
  return [choice, setThemeChoice]
}

/** A tela está escura agora: por escolha, ou porque o sistema pede e a escolha é "sistema". */
export function usePrefersDark(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => {
      const choice = themeChoice()
      return choice === 'dark' || (choice === 'system' && (media()?.matches ?? false))
    },
    () => false,
  )
}
