import { createContext, useContext } from 'react'
import type { Dictionary, Locale } from './locales'

export interface I18n {
  locale: Locale
  t: Dictionary
  setLocale: (locale: Locale) => void
  /** "Ana, Carla e Diego", na forma de cada idioma. */
  list: (items: string[]) => string
}

export const I18nContext = createContext<I18n | null>(null)

export function useI18n(): I18n {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n precisa estar dentro de <I18nProvider>')
  return value
}

export function useT(): Dictionary {
  return useI18n().t
}
