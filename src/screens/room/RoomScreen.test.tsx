import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { RoomEvent } from '@shared/protocol'
import { renderApp } from '../../test/render'
import { Scenario } from '../../test/scenario'
import { RoomScreen, type RoomScreenProps } from './RoomScreen'

function open(who: string, scenario: Scenario, extra: Partial<RoomScreenProps> = {}) {
  const send = vi.fn<(event: RoomEvent) => void>()
  const onLeave = vi.fn<(successorId?: string) => void>()
  const view = renderApp(
    <RoomScreen
      state={scenario.state}
      you={scenario.id(who)}
      now={scenario.now}
      shareUrl="https://pairmodoro.com/r/lontra-calma-k7m2xq"
      send={send}
      onLeave={onLeave}
      {...extra}
    />,
  )
  return { ...view, send, onLeave }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const noButton = (name: string | RegExp) => screen.queryByRole('button', { name })

describe('Sala antes de começar', () => {
  it('o admin começa o foco', async () => {
    const { user, send } = open('Ana', new Scenario().prepare())
    expect(screen.getByText('4 de 4 com tarefa. Você pode começar sem esperar.')).toBeInTheDocument()
    await user.click(button('Começar foco'))
    expect(send).toHaveBeenCalledWith({ type: 'start' })
  })

  it('o participante espera: não tem botão de começar nem troca o ritmo', async () => {
    const { user, send } = open('Bruno', new Scenario().prepare())
    expect(noButton('Começar foco')).not.toBeInTheDocument()
    expect(screen.getByText('Esperando Ana começar o foco.')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Curta' }))
    expect(send).not.toHaveBeenCalled()
    expect(screen.getByRole('radio', { name: 'Só Ana' })).toBeChecked()
  })

  it('o admin troca o ritmo e quem controla o timer', async () => {
    const { user, send } = open('Ana', new Scenario())
    expect(screen.getByText('Sessão longa · ciclo 1 de 4')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Curta' }))
    expect(send).toHaveBeenCalledWith({ type: 'set_rhythm', rhythm: 'short' })
    await user.click(screen.getByRole('radio', { name: 'Todos' }))
    expect(send).toHaveBeenCalledWith({ type: 'set_control', control: 'everyone' })
  })

  it('a tarefa é enviada ao apertar Enter', async () => {
    const { user, send } = open('Bruno', new Scenario())
    await user.type(screen.getByLabelText('No que você vai focar neste ciclo?'), 'Testes do cupom{Enter}')
    expect(send).toHaveBeenCalledWith({ type: 'set_task', text: 'Testes do cupom' })
  })

  it('mostra quantas vagas sobram', () => {
    open('Ana', new Scenario({ people: 7 }))
    expect(screen.getByText('Ainda cabe 1 pessoa. Mande o link para convidar.')).toBeInTheDocument()
  })
})

describe('Sala em foco', () => {
  it('mostra o relógio, o ciclo e o chat fechado', () => {
    open('Ana', new Scenario().focus(7 * 60_000))
    expect(screen.getByRole('timer')).toHaveTextContent('18:00')
    expect(screen.getByText('Ciclo 1 de 4')).toBeInTheDocument()
    expect(screen.getByText('Chat fechado durante o foco. Ele abre na pausa.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Mensagem para o grupo')).not.toBeInTheDocument()
  })

  it('o admin pausa e pula', async () => {
    const { user, send } = open('Ana', new Scenario().focus())
    await user.click(button('Pausar para todos'))
    expect(send).toHaveBeenLastCalledWith({ type: 'pause' })
    await user.click(button('Pular para a pausa'))
    expect(send).toHaveBeenLastCalledWith({ type: 'skip' })
  })

  it('o participante não pausa: pede', async () => {
    const { user, send } = open('Bruno', new Scenario().focus())
    expect(noButton('Pausar para todos')).not.toBeInTheDocument()
    expect(noButton('Encerrar sessão')).not.toBeInTheDocument()
    await user.click(button('Pedir pausa para todos'))
    expect(send).toHaveBeenCalledWith({ type: 'request', kind: 'pause' })
  })

  it('com o controle em "Todos", o participante também pausa', () => {
    open('Bruno', new Scenario().act('Ana', { type: 'set_control', control: 'everyone' }).focus())
    expect(button('Pausar para todos')).toBeInTheDocument()
    expect(noButton('Pedir pausa para todos')).not.toBeInTheDocument()
  })

  it('o pedido de pausa chega para o admin, que aceita ou recusa', async () => {
    const scenario = new Scenario().focus().act('Diego', { type: 'request', kind: 'pause' })
    const [request] = scenario.state.requests
    const { user, send } = open('Ana', scenario)
    const notice = screen.getByText('Diego pediu uma pausa para todos').closest('[role]') as HTMLElement
    await user.click(within(notice).getByRole('button', { name: 'Pausar' }))
    expect(send).toHaveBeenLastCalledWith({ type: 'resolve_request', id: request.id, accept: true })
    await user.click(within(notice).getByRole('button', { name: 'Agora não' }))
    expect(send).toHaveBeenLastCalledWith({ type: 'resolve_request', id: request.id, accept: false })
  })

  it('quem pediu não vê os botões de decidir', () => {
    open('Bruno', new Scenario().focus().act('Diego', { type: 'request', kind: 'pause' }))
    expect(noButton('Pausar')).not.toBeInTheDocument()
  })

  it('foco pausado: só quem controla retoma', async () => {
    const paused = () => new Scenario().focus().act('Ana', { type: 'pause' })
    const admin = open('Ana', paused())
    expect(screen.getByText('Foco pausado por Ana')).toBeInTheDocument()
    await admin.user.click(button('Retomar o foco'))
    expect(admin.send).toHaveBeenCalledWith({ type: 'resume' })
    admin.unmount()

    open('Bruno', paused())
    expect(noButton('Retomar o foco')).not.toBeInTheDocument()
    expect(screen.getByText('Ana retoma quando o grupo voltar.')).toBeInTheDocument()
  })

  it('marca a tarefa como feita e avisa que volta já', async () => {
    const { user, send } = open('Carla', new Scenario().focus())
    const done = screen.getByRole('checkbox', { name: 'Marcar a tarefa como feita' })
    expect(done).toHaveAccessibleDescription('Seu foco: Tela de endereço no mobile')
    await user.click(done)
    expect(send).toHaveBeenLastCalledWith({ type: 'toggle_done' })
    await user.click(button('Volto já'))
    expect(send).toHaveBeenLastCalledWith({ type: 'away', on: true })
    await user.click(button('Mandar um café'))
    expect(send).toHaveBeenLastCalledWith({ type: 'react', emoji: 'coffee' })
  })

  it('avisa quando o admin cai e quem assumiu passa a ter os controles', () => {
    open('Bruno', new Scenario().focus().drop('Ana'))
    expect(screen.getByText('Ana perdeu a conexão. Bruno, você controla o timer até a volta.')).toBeInTheDocument()
    expect(button('Pausar para todos')).toBeInTheDocument()
  })

  it('no último foco, avisa que vem a pausa final e depois o resumo', () => {
    open('Ana', new Scenario({ rhythm: 'short' }).focus())
    expect(screen.getByText('Último foco. Depois vem a pausa final de 5 min e o resumo.')).toBeInTheDocument()
    expect(button('Pular para a pausa')).toBeInTheDocument()
  })

  it('na pausa final, o botão leva ao resumo e não pede a próxima tarefa', () => {
    open('Ana', new Scenario({ rhythm: 'short' }).break())
    expect(screen.getByText('Última pausa. Quando zerar, a sessão termina e o resumo aparece.')).toBeInTheDocument()
    expect(button('Ir para o resumo')).toBeInTheDocument()
    expect(screen.queryByLabelText('No que você vai focar no próximo ciclo?')).not.toBeInTheDocument()
  })

  it('no foco, a conversa da pausa aparece só para leitura e pode ser recolhida', async () => {
    const scenario = new Scenario().break(0).wait(5 * 60_000)
    expect(scenario.state.phase).toBe('focus')
    const { user } = open('Bruno', scenario)
    const toggle = button('Conversa da sessão · 2 mensagens')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Frete resolvido, era arredondamento.')).toBeInTheDocument()
    expect(screen.getByText('Só leitura durante o foco. Você escreve de novo na pausa.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Mensagem para o grupo')).not.toBeInTheDocument()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Frete resolvido, era arredondamento.')).not.toBeInTheDocument()
  })

  it('liga os avisos pela antessala e mostra o estado no cabeçalho', async () => {
    const onToggleNotify = vi.fn()
    const { user } = open('Bruno', new Scenario(), { onToggleNotify })
    expect(button('Avisos desligados')).toHaveAttribute('aria-pressed', 'false')
    await user.click(button('Ativar avisos'))
    expect(onToggleNotify).toHaveBeenCalledTimes(1)
  })

  it('com os avisos bloqueados, explica onde liberar', () => {
    open('Bruno', new Scenario(), { notify: 'denied' })
    expect(screen.getByText('Os avisos estão bloqueados neste navegador. Dá para liberar nas configurações do site.')).toBeInTheDocument()
    expect(noButton('Ativar avisos')).not.toBeInTheDocument()
  })

  it('sem conexão, os controles ficam desabilitados', () => {
    open('Ana', new Scenario().focus(), { reconnecting: true })
    expect(screen.getByText('Reconectando. O relógio continua certo.')).toBeInTheDocument()
    expect(button('Pausar para todos')).toBeDisabled()
  })

  it('mostra o erro que a sala devolveu', () => {
    open('Bruno', new Scenario().focus(), { lastError: 'not_allowed' })
    expect(screen.getByRole('alert')).toHaveTextContent('Só quem controla o timer pode fazer isso.')
  })
})

describe('Sala em pausa', () => {
  it('abre o chat e mostra a conversa', async () => {
    const { user, send } = open('Ana', new Scenario().break())
    expect(screen.getByText('Frete resolvido, era arredondamento.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Mensagem para o grupo'), 'Boa, pessoal!{Enter}')
    expect(send).toHaveBeenCalledWith({ type: 'chat', text: 'Boa, pessoal!' })
    expect(screen.getByLabelText('Mensagem para o grupo')).toHaveValue('')
  })

  it('não manda mensagem vazia', async () => {
    const { user, send } = open('Ana', new Scenario().break())
    await user.type(screen.getByLabelText('Mensagem para o grupo'), '   {Enter}')
    expect(send).not.toHaveBeenCalled()
  })

  it('pergunta como foi o foco', async () => {
    const { user, send } = open('Ana', new Scenario().break())
    await user.click(button('Continuo no próximo'))
    expect(send).toHaveBeenCalledWith({ type: 'checkin', result: 'continue' })
  })

  it('mostra o check-in de cada pessoa', () => {
    open('Ana', new Scenario().break())
    expect(screen.getByText('Terminou')).toBeInTheDocument()
    expect(screen.getByText('Continua no próximo')).toBeInTheDocument()
  })

  it('o admin dá mais 5 minutos; o participante pede', async () => {
    const admin = open('Ana', new Scenario().break())
    await admin.user.click(button('+5 min'))
    expect(admin.send).toHaveBeenCalledWith({ type: 'extend' })
    admin.unmount()

    const other = open('Diego', new Scenario().break())
    expect(noButton('+5 min')).not.toBeInTheDocument()
    await other.user.click(button('Pedir +5 min'))
    expect(other.send).toHaveBeenCalledWith({ type: 'request', kind: 'extend' })
  })

  it('avisa nos últimos 30 segundos, com o número fixo', () => {
    open('Bruno', new Scenario().warning())
    expect(screen.getByText('O foco 2 de 4 começa em 30 segundos')).toBeInTheDocument()
  })
})

describe('Fim da sessão', () => {
  it('resume o que o grupo fez', () => {
    open('Ana', new Scenario().ended())
    expect(screen.getByRole('heading', { name: '4 ciclos, 1 h 40 de foco em grupo.' })).toBeInTheDocument()
    expect(screen.getByText('Fechar o fluxo de checkout')).toBeInTheDocument()
    expect(screen.getByText('Testes do cupom de desconto')).toBeInTheDocument()
  })

  it('só o admin responde se a meta foi atingida e começa outra rodada', async () => {
    const admin = open('Ana', new Scenario().ended())
    await admin.user.click(button('Atingida'))
    expect(admin.send).toHaveBeenLastCalledWith({ type: 'set_goal_result', result: 'reached' })
    await admin.user.click(button('Mais uma rodada'))
    expect(admin.send).toHaveBeenLastCalledWith({ type: 'again' })
    admin.unmount()

    const other = open('Bruno', new Scenario().ended())
    await other.user.click(button('Atingida'))
    expect(other.send).not.toHaveBeenCalled()
    expect(noButton('Mais uma rodada')).not.toBeInTheDocument()
    expect(screen.getByText('Ana pode começar outra rodada.')).toBeInTheDocument()
  })
})

describe('Pessoas e saída', () => {
  it('o admin remove uma pessoa depois de confirmar', async () => {
    const scenario = new Scenario().focus()
    const { user, send } = open('Ana', scenario)
    await user.click(button('Opções de Bruno'))
    await user.click(button('Remover da sala'))
    expect(screen.getByRole('dialog', { name: 'Remover Bruno da sala?' })).toBeInTheDocument()
    expect(send).not.toHaveBeenCalled()
    await user.click(button('Remover'))
    expect(send).toHaveBeenCalledWith({ type: 'kick', memberId: scenario.id('Bruno') })
  })

  it('o admin passa o controle para outra pessoa', async () => {
    const scenario = new Scenario().focus()
    const { user, send } = open('Ana', scenario)
    await user.click(button('Opções de Carla'))
    await user.click(button('Passar o controle para Carla'))
    expect(send).toHaveBeenCalledWith({ type: 'transfer_admin', memberId: scenario.id('Carla') })
  })

  it('o participante não tem opções sobre os outros', () => {
    open('Bruno', new Scenario().focus())
    expect(noButton(/^Opções de/)).not.toBeInTheDocument()
  })

  it('quem assumiu temporariamente remove, mas não passa o controle adiante', async () => {
    const { user } = open('Bruno', new Scenario().focus().drop('Ana'))
    await user.click(button('Opções de Carla'))
    expect(button('Remover da sala')).toBeInTheDocument()
    expect(noButton('Passar o controle para Carla')).not.toBeInTheDocument()
  })

  it('o participante sai direto', async () => {
    const { user, onLeave } = open('Bruno', new Scenario().focus())
    await user.click(button('Sair'))
    expect(onLeave).toHaveBeenCalledWith()
  })

  it('o admin escolhe quem assume antes de sair', async () => {
    const scenario = new Scenario().focus()
    const { user, onLeave } = open('Ana', scenario)
    await user.click(button('Sair'))
    expect(screen.getByRole('dialog', { name: 'Você é admin. Quem assume a sala?' })).toBeInTheDocument()
    expect(onLeave).not.toHaveBeenCalled()
    await user.click(screen.getByRole('radio', { name: /Diego/ }))
    await user.click(button('Sair e passar o controle'))
    expect(onLeave).toHaveBeenCalledWith(scenario.id('Diego'))
  })

  it('admin sem mais ninguém na sala sai direto', async () => {
    const { user, onLeave } = open('Ana', new Scenario({ people: 1 }))
    await user.click(button('Sair'))
    expect(onLeave).toHaveBeenCalledWith()
  })

  it('encerrar a sessão pede confirmação', async () => {
    const { user, send } = open('Ana', new Scenario().focus())
    await user.click(button('Encerrar sessão'))
    expect(send).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog', { name: 'Encerrar a sessão para todos?' })
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar sessão' }))
    expect(send).toHaveBeenCalledWith({ type: 'end' })
  })
})
