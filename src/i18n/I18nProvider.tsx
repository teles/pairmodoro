import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { I18nContext, type I18n } from './context'
import { DICTIONARIES, initialLocale, rememberLocale, type Locale } from './locales'

export interface I18nProviderProps {
  children: ReactNode
  /** Fixa o idioma, ignorando o navegador. Usado no Storybook e nos testes. */
  locale?: Locale
}

export function I18nProvider({ children, locale: fixed }: I18nProviderProps) {
  const [chosen, setChosen] = useState<Locale>(() => fixed ?? initialLocale())
  const locale = fixed ?? chosen

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const setLocale = useCallback((next: Locale) => {
    rememberLocale(next)
    setChosen(next)
  }, [])

  const value = useMemo<I18n>(() => {
    const formatter = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' })
    return {
      locale,
      t: DICTIONARIES[locale],
      setLocale,
      list: (items) => formatter.format(items),
    }
  }, [locale, setLocale])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
