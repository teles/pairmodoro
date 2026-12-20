import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LEGAL } from '../legal/content'
import { LOCALES } from '../i18n'
import { renderApp } from '../test/render'
import LegalPage from './Legal'

describe('Privacidade e termos', () => {
  it('mostra a privacidade, com a data e os links para os termos e o contato', () => {
    renderApp(<LegalPage kind="privacy" />, { path: '/privacy' })
    expect(screen.getByRole('heading', { level: 1, name: 'Privacidade' })).toBeInTheDocument()
    expect(screen.getByText('Última atualização: 20 de dezembro de 2026')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Medição de uso' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Termos de uso' })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: 'Repositório no GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/teles/pairmodoro/issues',
    )
    expect(document.title).toBe('Privacidade | Pairmodoro')
  })

  it('os termos dizem de quem são as marcas Pomodoro e que o app não tem relação com ele', () => {
    renderApp(<LegalPage kind="terms" />, { path: '/terms' })
    expect(screen.getByRole('heading', { name: 'Marcas' })).toBeInTheDocument()
    expect(screen.getByText(/Pomodoro® e Pomodoro Technique® são marcas registradas de Francesco Cirillo/)).toBeInTheDocument()
  })

  it('os três idiomas têm as mesmas seções', () => {
    for (const kind of ['privacy', 'terms'] as const) {
      const sizes = LOCALES.map((locale) => LEGAL[locale][kind].sections.map((section) => section.paragraphs.length))
      for (const size of sizes) expect(size).toEqual(sizes[0])
    }
  })
})
