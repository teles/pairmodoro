import { render, type RenderResult } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider, type Locale } from '../i18n'

/** Renderiza dentro do app (idioma e rotas) e devolve o `user` para interagir. */
export function renderApp(
  ui: ReactElement,
  options: { locale?: Locale; path?: string } = {},
): RenderResult & { user: UserEvent; history: string[] } {
  const location = memoryLocation({ path: options.path ?? '/', record: true })
  const user = userEvent.setup()
  const result = render(
    <I18nProvider locale={options.locale ?? 'pt-BR'}>
      <Router hook={location.hook}>{ui}</Router>
    </I18nProvider>,
  )
  return { ...result, user, history: location.history }
}
