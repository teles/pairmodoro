import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '../test/render'
import { Scenario } from '../test/scenario'
import { JoinScreen } from './JoinScreen'

function open(scenario: Scenario, extra: Partial<Parameters<typeof JoinScreen>[0]> = {}) {
  const onJoin = vi.fn()
  const view = renderApp(
    <JoinScreen preview={scenario.preview()} now={scenario.now} initial={null} onJoin={onJoin} {...extra} />,
  )
  return { ...view, onJoin }
}

describe('Antessala', () => {
  it('mostra a sala antes de a pessoa entrar', () => {
    open(new Scenario().focus(7 * 60_000))
    expect(screen.getByRole('heading', { name: 'Lontra Calma' })).toBeInTheDocument()
    expect(screen.getByText('Em foco')).toBeInTheDocument()
    expect(screen.getByText('Faltam 18:00, ciclo 1 de 4')).toBeInTheDocument()
    expect(screen.getByText('Ana (admin), Bruno, Carla e Diego')).toBeInTheDocument()
    expect(screen.getByText('Fechar o fluxo de checkout')).toBeInTheDocument()
  })

  it('mostra só quem está na sala agora, não quem fechou a aba há pouco', () => {
    open(new Scenario().focus().drop('Diego'))
    expect(screen.getByText('Ana (admin), Bruno e Carla')).toBeInTheDocument()
  })

  it('pede o apelido antes de entrar', async () => {
    const { user, onJoin } = open(new Scenario({ people: 2 }))
    await user.click(screen.getByRole('button', { name: 'Entrar na sala' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escreva um apelido para entrar.')
    expect(onJoin).not.toHaveBeenCalled()
  })

  it('entra com o apelido limpo e a primeira cor livre', async () => {
    const { user, onJoin } = open(new Scenario({ people: 2 }))
    await user.type(screen.getByLabelText('Qual é o seu apelido?'), '  Mari   Silva ')
    await user.click(screen.getByRole('button', { name: 'Entrar na sala' }))
    // Ana é tomate e Bruno é azul: sobra laranja.
    expect(onJoin).toHaveBeenCalledWith({ name: 'Mari Silva', color: 'orange' })
  })

  it('deixa escolher outra cor', async () => {
    const { user, onJoin } = open(new Scenario({ people: 1 }))
    await user.type(screen.getByLabelText('Qual é o seu apelido?'), 'Mari')
    await user.click(screen.getByRole('radio', { name: 'Roxo' }))
    await user.click(screen.getByRole('button', { name: 'Entrar na sala' }))
    expect(onJoin).toHaveBeenCalledWith({ name: 'Mari', color: 'purple' })
  })

  it('lembra o apelido e a cor de quem já usou o Pairmodoro', () => {
    open(new Scenario({ people: 1 }), { initial: { name: 'Mari', color: 'pink' } })
    expect(screen.getByLabelText('Qual é o seu apelido?')).toHaveValue('Mari')
    expect(screen.getByRole('radio', { name: 'Rosa' })).toBeChecked()
  })

  it('troca a cor lembrada se alguém na sala já estiver com ela', () => {
    open(new Scenario({ people: 2 }), { initial: { name: 'Mari', color: 'blue' } })
    expect(screen.getByRole('radio', { name: 'Azul' })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'Laranja' })).toBeChecked()
  })

  it('avisa que a entrada no meio do foco é silenciosa', () => {
    open(new Scenario().focus())
    expect(screen.getByText('Você entra em silêncio, no meio do foco. O chat abre na pausa.')).toBeInTheDocument()
  })

  it('na sala que começa ao entrar, avisa que o foco abre com a entrada', () => {
    const scenario = new Scenario({ people: 0 })
    open(scenario, { preview: { ...scenario.preview(), startsOnJoin: true } })
    expect(screen.getByText('O foco começa quando você entrar')).toBeInTheDocument()
    expect(
      screen.getByText('O foco começa assim que você entrar. Dá para escrever a tarefa com o relógio já correndo.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Dá tempo de escrever sua tarefa/)).not.toBeInTheDocument()
  })

  it('fala inglês e espanhol', () => {
    const scenario = new Scenario().focus(7 * 60_000)
    const { unmount } = renderApp(
      <JoinScreen preview={scenario.preview()} now={scenario.now} initial={null} onJoin={() => {}} />,
      { locale: 'en' },
    )
    expect(screen.getByRole('button', { name: 'Join the room' })).toBeInTheDocument()
    expect(screen.getByText('Ana (admin), Bruno, Carla, and Diego')).toBeInTheDocument()
    unmount()
    renderApp(<JoinScreen preview={scenario.preview()} now={scenario.now} initial={null} onJoin={() => {}} />, {
      locale: 'es',
    })
    expect(screen.getByRole('button', { name: 'Entrar a la sala' })).toBeInTheDocument()
  })
})
