import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/render'
import { Home } from './Home'

describe('Página inicial', () => {
  it('mostra a duração inteira de cada sessão, com a longa já escolhida', () => {
    renderApp(<Home />)
    const short = screen.getByRole('radio', { name: /Curta/ })
    const long = screen.getByRole('radio', { name: /Longa/ })
    expect(short).not.toBeChecked()
    expect(long).toBeChecked()
    expect(screen.getByText('30 min')).toBeInTheDocument()
    expect(screen.getByText('2h10')).toBeInTheDocument()
    // As pausas do meio entram na frase: 4 × 25 + 3 × 5 + 15 dá as 2h10 do total.
    expect(screen.getByText('4 focos de 25 min, pausas de 5 min e a última de 15 min')).toBeInTheDocument()
  })

  it('troca de sessão com um toque', async () => {
    const { user } = renderApp(<Home />)
    await user.click(screen.getByText('30 min'))
    expect(screen.getByRole('radio', { name: /Curta/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Longa/ })).not.toBeChecked()
    expect(screen.getByText('Linha do tempo · sessão curta')).toBeInTheDocument()
  })

  it('pede o apelido antes de criar a sala', async () => {
    const { user } = renderApp(<Home />)
    await user.click(screen.getByRole('button', { name: 'Criar sala' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escreva um apelido para criar a sala.')
    expect(screen.getByRole('textbox', { name: 'Seu apelido' })).toHaveAttribute('aria-invalid', 'true')
  })

  it('leva o link colado embaixo até a sala', async () => {
    const { user, history } = renderApp(<Home />)
    const field = screen.getByRole('textbox', { name: 'Link da sala' })
    await user.type(field, 'qualquer coisa')
    await user.click(screen.getByRole('button', { name: 'Ir para a sala' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Esse link não parece ser de uma sala.')
    await user.clear(field)
    await user.type(field, 'https://pairmodoro.com/r/lontra-calma-k7m2xq')
    await user.click(screen.getByRole('button', { name: 'Ir para a sala' }))
    expect(history.at(-1)).toBe('/r/lontra-calma-k7m2xq')
  })

  it('escreve a duração no formato de cada idioma', () => {
    renderApp(<Home />, { locale: 'en' })
    expect(screen.getByText('2h 10m')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Short/ })).toBeInTheDocument()
  })
})
