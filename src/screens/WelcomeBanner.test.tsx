import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/render'
import { Home } from './Home'
import { REPO_URL, WelcomeBanner } from './WelcomeBanner'

const fromProductHunt = () => sessionStorage.setItem('pairmodoro:origin', 'producthunt')

describe('boas-vindas para quem vem do Product Hunt', () => {
  it('aparece na página inicial, com o link do código aberto', () => {
    fromProductHunt()
    renderApp(<Home />)
    const banner = screen.getByRole('complementary', { name: 'Boas-vindas' })
    expect(banner).toHaveTextContent('Olá, pessoal do Product Hunt! O Pairmodoro é gratuito, de código aberto e não pede cadastro.')
    const link = screen.getByRole('link', { name: 'de código aberto' })
    expect(link).toHaveAttribute('href', REPO_URL)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('também para quem já usou o app', () => {
    fromProductHunt()
    localStorage.setItem('pairmodoro:profile', JSON.stringify({ name: 'Ana', color: 'tomato' }))
    renderApp(<Home />)
    expect(screen.getByRole('complementary', { name: 'Boas-vindas' })).toBeInTheDocument()
  })

  it('não aparece para quem veio de outro lugar', () => {
    sessionStorage.setItem('pairmodoro:origin', 'linkedin')
    renderApp(<Home />)
    expect(screen.queryByRole('complementary', { name: 'Boas-vindas' })).not.toBeInTheDocument()
  })

  it('fechada, não volta', async () => {
    fromProductHunt()
    const { unmount } = renderApp(<WelcomeBanner />)
    await userEvent.click(screen.getByRole('button', { name: 'Fechar boas-vindas' }))
    expect(screen.queryByRole('complementary', { name: 'Boas-vindas' })).not.toBeInTheDocument()
    unmount()
    renderApp(<WelcomeBanner />)
    expect(screen.queryByRole('complementary', { name: 'Boas-vindas' })).not.toBeInTheDocument()
  })
})
