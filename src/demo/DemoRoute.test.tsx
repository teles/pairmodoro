import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { saveProfile } from '../room/identity'
import { loadRecent } from '../room/recent'
import { renderApp } from '../test/render'
import DemoRoute from './DemoRoute'

describe('Página da demonstração', () => {
  it('abre a sala já no foco, com a faixa, os colegas e o primeiro passo do guia', async () => {
    renderApp(<DemoRoute />, { path: '/demo' })
    expect(await screen.findByText('1 de 3 · Foco')).toBeInTheDocument()
    expect(screen.getByText('Bruno, Carla e Diego são simulados. Nada sai do seu navegador.')).toBeInTheDocument()
    expect(screen.getByText('Todo mundo no mesmo relógio. O chat fica fechado até a pausa.')).toBeInTheDocument()
    expect(screen.getAllByText('Bruno').length).toBeGreaterThan(0)
    expect(screen.getByText('Você')).toBeInTheDocument()
    expect(screen.getByText(/Lançar o novo checkout/)).toBeInTheDocument()
  })

  it('usa o apelido de quem já usou o Pairmodoro e não guarda a sala no "Voltar para a sala"', async () => {
    saveProfile({ name: 'Mari', color: 'blue' })
    renderApp(<DemoRoute />, { path: '/demo' })
    expect(await screen.findByText('1 de 3 · Foco')).toBeInTheDocument()
    expect(screen.getAllByText('Mari').length).toBeGreaterThan(0)
    expect(loadRecent()).toEqual([])
  })

  it('"Criar sala de verdade" leva para a página inicial', async () => {
    const { user, history } = renderApp(<DemoRoute />, { path: '/demo' })
    await user.click(await screen.findByRole('button', { name: 'Criar sala de verdade' }))
    expect(history.at(-1)).toBe('/')
  })

  it('fala inglês', async () => {
    renderApp(<DemoRoute />, { path: '/demo', locale: 'en' })
    expect(await screen.findByText('1 of 3 · Focus')).toBeInTheDocument()
    expect(screen.getByText('Bruno, Carla and Diego are simulated. Nothing leaves your browser.')).toBeInTheDocument()
  })
})
