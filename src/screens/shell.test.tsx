import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/render'
import { SiteHeader } from './shell'

describe('Menu de tema do cabeçalho', () => {
  it('abre com a opção do sistema marcada e troca para o escuro', async () => {
    const { user } = renderApp(<SiteHeader />)
    await user.click(screen.getByRole('button', { name: 'Tema: Sistema' }))
    const menu = screen.getByRole('menu', { name: 'Tema' })
    const system = screen.getByRole('menuitemradio', { name: 'Sistema' })
    expect(menu).toBeInTheDocument()
    expect(system).toHaveAttribute('aria-checked', 'true')
    expect(system).toHaveFocus()
    await user.click(screen.getByRole('menuitemradio', { name: 'Escuro' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(screen.getByRole('button', { name: 'Tema: Escuro' })).toHaveFocus()
  })

  it('anda pelas opções com as setas e escolhe com Enter', async () => {
    const { user } = renderApp(<SiteHeader />)
    await user.click(screen.getByRole('button', { name: 'Tema: Sistema' }))
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitemradio', { name: 'Claro' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('pairmodoro:theme')).toBe('light')
  })

  it('fecha com Esc sem trocar nada', async () => {
    const { user } = renderApp(<SiteHeader />)
    await user.click(screen.getByRole('button', { name: 'Tema: Sistema' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(document.documentElement.dataset.theme).toBeUndefined()
  })

  it('fala o idioma da tela', async () => {
    const { user } = renderApp(<SiteHeader />, { locale: 'es' })
    await user.click(screen.getByRole('button', { name: 'Tema: Sistema' }))
    expect(screen.getByRole('menuitemradio', { name: 'Oscuro' })).toBeInTheDocument()
  })
})
