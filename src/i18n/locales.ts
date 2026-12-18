import type { Locale } from '../api/client'
import { en } from './en'
import { es } from './es'
import { ptBR, type Dictionary } from './pt-BR'

export type { Dictionary, Locale }

export const LOCALES: Locale[] = ['pt-BR', 'en', 'es']
export const DICTIONARIES: Record<Locale, Dictionary> = { 'pt-BR': ptBR, en, es }

const STORAGE = 'pairmodoro:locale'

/** Idioma do navegador, caindo para inglês quando não é um dos três. */
export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const code = language.toLowerCase()
    if (code.startsWith('pt')) return 'pt-BR'
    if (code.startsWith('es')) return 'es'
    if (code.startsWith('en')) return 'en'
  }
  return 'en'
}

export function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE)
  if (saved && LOCALES.includes(saved as Locale)) return saved as Locale
  return detectLocale(navigator.languages ?? [navigator.language])
}

export function rememberLocale(locale: Locale): void {
  localStorage.setItem(STORAGE, locale)
}
