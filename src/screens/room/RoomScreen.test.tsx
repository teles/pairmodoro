import { fireEvent, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RoomEvent } from '@shared/protocol'
import { addHabit, linkHabitRoom, loadHabits, recordHabitProgress } from '../../room/habits'
import { recordFocus } from '../../room/history'
import { roomPref, setRoomPref } from '../../room/prefs'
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

  it('sozinho na sala, o botão de copiar mostra o texto curto e diz o nome inteiro ao leitor de tela', async () => {
    const { user } = open('Ana', new Scenario({ people: 1 }))
    const card = screen.getByText('Sua sala está pronta. Chame o grupo.').parentElement!
    const copy = within(card).getByRole('button', { name: 'Copiar link' })
    expect(copy).toHaveTextContent(/^Copiar$/)
    await user.click(copy)
    expect(within(card).getByRole('button', { name: 'Link copiado' })).toHaveTextContent(/^Copiado$/)
    expect(await navigator.clipboard.readText()).toBe('https://pairmodoro.com/r/lontra-calma-k7m2xq')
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

  it('liga os avisos pela antessala e mostra o estado em Ajustes', async () => {
    const onToggleNotify = vi.fn()
    const { user } = open('Bruno', new Scenario(), { onToggleNotify })
    await user.click(button('Ativar avisos'))
    expect(onToggleNotify).toHaveBeenCalledTimes(1)
    await user.click(button('Ajustes'))
    expect(screen.getByRole('switch', { name: 'Avisos do navegador' })).toHaveAttribute('aria-checked', 'false')
  })

  it('a pílula do som ambiente liga e desliga o som de quem clica, mesmo sem conexão', async () => {
    const onAmbient = vi.fn()
    const { user, send } = open('Bruno', new Scenario().focus(), { onAmbient, reconnecting: true })
    // Sem escolha guardada, a pílula começa no lo-fi.
    const pill = button('Som ambiente: Lo-fi')
    expect(pill).toHaveAttribute('aria-pressed', 'false')
    await user.click(pill)
    expect(onAmbient).toHaveBeenCalledWith({ on: true, kind: 'lofi', volume: 0.5 })
    expect(send).not.toHaveBeenCalled()
  })

  it('na antessala, a mesma pílula liga o som antes de começar', async () => {
    const onAmbient = vi.fn()
    const { user } = open('Bruno', new Scenario(), { onAmbient, ambient: { on: false, kind: 'cafe', volume: 0.4 } })
    expect(screen.getByText('Som ambiente para o foco. Outros sons e o volume ficam em Ajustes.')).toBeInTheDocument()
    await user.click(button('Som ambiente: Café'))
    expect(onAmbient).toHaveBeenCalledWith({ on: true, kind: 'cafe', volume: 0.4 })
  })

  it('a pílula mostra o último som escolhido', () => {
    open('Bruno', new Scenario().focus(), { ambient: { on: true, kind: 'brown', volume: 0.3 } })
    expect(button('Som ambiente: Ruído marrom')).toHaveAttribute('aria-pressed', 'true')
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

  it('na sala de um hábito, mostra como o hábito ficou', () => {
    const habit = addHabit({ name: 'Leitura', perDay: 1 })
    if (!habit) throw new Error('hábito não criado')
    linkHabitRoom(habit.id, { slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' })
    recordHabitProgress('lontra-calma-k7m2xq', 'm1', 0)
    recordHabitProgress('lontra-calma-k7m2xq', 'm1', 1)
    open('Ana', new Scenario().ended())
    const card = screen.getByRole('article')
    expect(within(card).getByRole('heading', { name: 'Leitura' })).toBeInTheDocument()
    expect(card).toHaveTextContent('Feito hoje')
    expect(card).toHaveTextContent('1 dia seguido')
  })

  it('na sala do hábito de outra pessoa, dá para criar o seu, ligado à mesma sala', async () => {
    const scenario = new Scenario().ended()
    scenario.record.state.habit = true
    const { user } = open('Bruno', scenario)
    expect(screen.getByRole('heading', { name: 'Fazer junto todo dia' })).toBeInTheDocument()
    await user.click(button('Criar meu hábito'))
    const dialog = screen.getByRole('dialog', { name: 'Novo hábito' })
    expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveValue('Fechar o fluxo de checkout')
    await user.click(within(dialog).getByRole('button', { name: 'Criar hábito' }))

    const habits = loadHabits()
    expect(habits).toHaveLength(1)
    expect(habits[0].room).toEqual({ slug: 'lontra-calma-k7m2xq', name: 'Lontra Calma' })
    // Os 4 focos que Bruno fez nesta sessão já contam hoje.
    expect(Object.values(habits[0].days)).toEqual([4])
    expect(screen.queryByRole('heading', { name: 'Fazer junto todo dia' })).not.toBeInTheDocument()
    expect(screen.getByRole('article')).toHaveTextContent('Feito hoje')
  })

  it('fora da sala de um hábito, nada de hábito', () => {
    open('Ana', new Scenario().ended())
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Fazer junto todo dia' })).not.toBeInTheDocument()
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

  it('cada pessoa dá a sua nota com um toque', async () => {
    const { user, send } = open('Bruno', new Scenario().ended())
    expect(screen.getByRole('heading', { name: 'Como foi focar com o grupo?' })).toBeInTheDocument()
    expect(screen.getByText('O grupo não vê a sua nota.')).toBeInTheDocument()
    await user.click(button('Nota 4 de 5'))
    expect(send).toHaveBeenLastCalledWith({ type: 'rate', score: 4 })
  })

  it('depois da nota, marca o que pesou ou pula', async () => {
    const { user, send } = open('Bruno', new Scenario().ended().act('Bruno', { type: 'rate', score: 4 }))
    expect(button('Nota 4 de 5')).toBeDisabled()
    expect(button('Enviar')).toBeDisabled()
    await user.click(button('O relógio junto ajudou'))
    await user.click(button('Faltou gente'))
    expect(button('Faltou gente')).toHaveAttribute('aria-pressed', 'true')
    await user.click(button('Enviar'))
    expect(send).toHaveBeenLastCalledWith({ type: 'rate_reasons', reasons: ['clock_helped', 'too_few'] })
    await user.click(button('Pular'))
    expect(send).toHaveBeenLastCalledWith({ type: 'rate_reasons', reasons: [] })
  })

  it('quem já respondeu vê só o agradecimento', () => {
    const scenario = new Scenario()
      .ended()
      .act('Bruno', { type: 'rate', score: 5 })
      .act('Bruno', { type: 'rate_reasons', reasons: [] })
    open('Bruno', scenario)
    expect(screen.getByText('Valeu! Isso ajuda a melhorar o Pairmodoro.')).toBeInTheDocument()
    expect(noButton('Nota 5 de 5')).not.toBeInTheDocument()
  })
})

describe('Seu dia, no fim da sessão', () => {
  /** A sala conta `count` focos para a pessoa, hoje, numa sala qualquer. */
  function focusesToday(count: number) {
    for (let seen = 0; seen <= count; seen += 1) recordFocus('lontra-calma-k7m2xq', 'm1', seen, 25 * 60_000)
  }

  it('mostra os pomodoros de hoje e da semana e leva ao histórico na página inicial', async () => {
    focusesToday(3)
    const { user, history } = open('Ana', new Scenario().ended())
    const card = screen.getByRole('region', { name: 'Seu dia' })
    expect(within(card).getByText('3 pomodoros hoje')).toBeInTheDocument()
    expect(within(card).getByText('3 nesta semana')).toBeInTheDocument()
    expect(within(card).getByRole('img')).toHaveAccessibleName('Últimos 7 dias: 1 com pomodoro')
    await user.click(within(card).getByRole('link', { name: 'Ver meu histórico' }))
    expect(history.at(-1)).toBe('/#pomodoros')
  })

  it('sem pomodoro hoje, o cartão não aparece', () => {
    open('Ana', new Scenario().ended())
    expect(screen.queryByRole('region', { name: 'Seu dia' })).not.toBeInTheDocument()
  })

  it('durante a sessão ele não aparece: só no resumo', () => {
    focusesToday(1)
    open('Ana', new Scenario().break())
    expect(screen.queryByRole('region', { name: 'Seu dia' })).not.toBeInTheDocument()
  })
})

describe('Colheita da sala', () => {
  it('no foco, a cesta fica embaixo de quem está na sala', () => {
    open('Ana', new Scenario().focus())
    const basket = screen.getByRole('region', { name: 'Cesta da sala' })
    expect(basket).toHaveTextContent('vazia')
    expect(basket).toHaveTextContent('0 tomates na cesta da sala')
    expect(basket).toHaveTextContent('Os tomates deste foco amadurecem até o fim do tempo.')
  })

  it('quem entrou depois da metade do foco sabe que colhe a partir do próximo', () => {
    open('Elisa', new Scenario().focus(15 * 60_000).enter('Elisa'))
    expect(screen.getByRole('region', { name: 'Cesta da sala' })).toHaveTextContent(
      'Você entrou depois da metade do foco: colhe a partir do próximo.',
    )
  })

  it('na pausa, mostra quem colheu o tomate do foco', () => {
    open('Bruno', new Scenario().break())
    const heading = screen.getByRole('heading', { name: 'Ciclo 1 colhido: +4 tomates' })
    expect(screen.getByRole('list', { name: 'Colheram: Ana, Bruno, Carla, Diego' })).toBeInTheDocument()
    expect(heading.nextElementSibling).toHaveTextContent('Todo mundo colheu · Cesta da sala: 4 tomates')
  })

  it('no foco seguinte, a cesta guarda os tomates', () => {
    const rhythm = 'long'
    const scenario = new Scenario({ rhythm }).break(0).wait(5 * 60_000 + 60_000)
    open('Ana', scenario)
    expect(screen.getByRole('region', { name: 'Cesta da sala' })).toHaveTextContent('4 colhidos')
  })

  it('pular o foco não mostra colheita na pausa', () => {
    open('Ana', new Scenario().focus().act('Ana', { type: 'skip' }))
    expect(screen.queryByRole('heading', { name: /colhido/ })).not.toBeInTheDocument()
  })

  it('no fim da sessão, mostra quantos tomates a rodada colheu', async () => {
    const { user } = open('Ana', new Scenario().ended())
    expect(screen.getByRole('heading', { name: 'A sala colheu 16 tomates' })).toBeInTheDocument()
    await user.click(button('Copiar resumo'))
    expect(await navigator.clipboard.readText()).toContain('A sala colheu 16 tomates')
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

describe('Logo', () => {
  it('leva à página inicial sem sair da sala: ninguém é avisado, o lugar fica guardado', async () => {
    const { user, history, onLeave, send } = open('Bruno', new Scenario().break())
    const logo = screen.getByRole('link', { name: 'Ir para o início' })
    expect(logo).toHaveAttribute('href', '/')
    await user.click(logo)
    expect(history.at(-1)).toBe('/')
    expect(onLeave).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('no foco também vai direto, se ninguém pediu para confirmar', async () => {
    const { user, history } = open('Bruno', new Scenario().focus())
    await user.click(screen.getByRole('link', { name: 'Ir para o início' }))
    expect(history.at(-1)).toBe('/')
    expect(screen.queryByRole('dialog', { name: 'Sair no meio do foco?' })).not.toBeInTheDocument()
  })
})

describe('Confirmar antes de sair', () => {
  const dialog = () => screen.getByRole('dialog', { name: 'Sair no meio do foco?' })
  const noDialog = () => expect(screen.queryByRole('dialog', { name: 'Sair no meio do foco?' })).not.toBeInTheDocument()

  it('no foco, o Sair pergunta antes e diz quanto falta e o que se perde', async () => {
    setRoomPref('confirmLeave', true)
    const { user, onLeave } = open('Bruno', new Scenario().focus(7 * 60_000))
    await user.click(button('Sair'))
    expect(onLeave).not.toHaveBeenCalled()
    expect(dialog()).toHaveTextContent('Faltam 18 min. Se você sair agora, não colhe o tomate deste foco. A sala continua sem você.')
    await user.click(within(dialog()).getByRole('button', { name: 'Sair mesmo assim' }))
    expect(onLeave).toHaveBeenCalledWith()
    noDialog()
  })

  it('"Continuar focando" fecha a pergunta e deixa tudo como estava', async () => {
    setRoomPref('confirmLeave', true)
    const { user, onLeave, history } = open('Bruno', new Scenario().focus())
    await user.click(button('Sair'))
    await user.click(within(dialog()).getByRole('button', { name: 'Continuar focando' }))
    noDialog()
    expect(onLeave).not.toHaveBeenCalled()
    expect(history).toEqual(['/'])
  })

  it('o logo pergunta antes de ir para o início, e explica que o lugar fica guardado', async () => {
    setRoomPref('confirmLeave', true)
    const { user, history, onLeave } = open('Bruno', new Scenario().focus(7 * 60_000))
    await user.click(screen.getByRole('link', { name: 'Ir para o início' }))
    expect(history).toEqual(['/'])
    expect(dialog()).toHaveTextContent('Faltam 18 min. O foco continua na sala e o seu lugar fica guardado: dá para voltar pela página inicial.')
    await user.click(within(dialog()).getByRole('button', { name: 'Sair mesmo assim' }))
    expect(history).toEqual(['/', '/'])
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('a admin confirma e depois escolhe quem assume a sala', async () => {
    setRoomPref('confirmLeave', true)
    const scenario = new Scenario().focus()
    const { user, onLeave } = open('Ana', scenario)
    await user.click(button('Sair'))
    await user.click(within(dialog()).getByRole('button', { name: 'Sair mesmo assim' }))
    expect(onLeave).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Você é admin. Quem assume a sala?' })).toBeInTheDocument()
    await user.click(button('Sair e passar o controle'))
    expect(onLeave).toHaveBeenCalledTimes(1)
  })

  it('fora do foco não pergunta: antes de começar, na pausa e no fim', async () => {
    setRoomPref('confirmLeave', true)
    for (const scenario of [new Scenario(), new Scenario().break(), new Scenario().ended()]) {
      const { user, onLeave, unmount } = open('Bruno', scenario)
      await user.click(button('Sair'))
      expect(onLeave).toHaveBeenCalledWith()
      noDialog()
      unmount()
    }
  })

  it('se o foco acabar com a pergunta aberta, ela some', async () => {
    setRoomPref('confirmLeave', true)
    const scenario = new Scenario().focus(7 * 60_000)
    const onLeave = vi.fn()
    /** A sala com um botão de teste que faz o relógio andar até o foco acabar. */
    function Live() {
      const [, refresh] = useState(0)
      return (
        <>
          <button
            type="button"
            onClick={() => {
              scenario.wait(scenario.state.phaseEndsAt! - scenario.now)
              refresh((turn) => turn + 1)
            }}
          >
            a fase acaba
          </button>
          <RoomScreen
            state={scenario.state}
            you={scenario.id('Bruno')}
            now={scenario.now}
            shareUrl="https://pairmodoro.com/r/lontra-calma-k7m2xq"
            send={vi.fn()}
            onLeave={onLeave}
          />
        </>
      )
    }
    const { user } = renderApp(<Live />)
    await user.click(button('Sair'))
    expect(dialog()).toBeInTheDocument()
    await user.click(screen.getByText('a fase acaba'))
    expect(scenario.state.phase).toBe('break')
    noDialog()
    // E não volta sozinha quando o foco seguinte começa.
    await user.click(screen.getByText('a fase acaba'))
    expect(scenario.state.phase).toBe('focus')
    noDialog()
    expect(onLeave).not.toHaveBeenCalled()
  })
})

describe('Nome da sala', () => {
  it('quem decide sobre a sala troca o nome pelo cabeçalho', async () => {
    const { user, send } = open('Ana', new Scenario())
    await user.click(button('Lontra Calma: mudar o nome da sala'))
    const dialog = screen.getByRole('dialog', { name: 'Nome da sala' })
    const field = within(dialog).getByRole('textbox', { name: 'Nome da sala' })
    expect(field).toHaveValue('Lontra Calma')
    expect(field).toHaveAttribute('maxlength', '40')
    expect(dialog).toHaveTextContent('12 de 40')
    expect(dialog).toHaveTextContent('Todo mundo na sala vê o nome novo. O link continua o mesmo.')
    await user.clear(field)
    await user.type(field, '  Time de   design ')
    expect(dialog).toHaveTextContent('19 de 40')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(send).toHaveBeenCalledWith({ type: 'set_name', name: 'Time de design' })
    expect(screen.queryByRole('dialog', { name: 'Nome da sala' })).not.toBeInTheDocument()
  })

  it('salva com Enter, no meio do foco também', async () => {
    const { user, send } = open('Ana', new Scenario().focus())
    await user.click(button('Lontra Calma: mudar o nome da sala'))
    const field = screen.getByRole('textbox', { name: 'Nome da sala' })
    await user.clear(field)
    await user.type(field, 'Squad de pagamentos{Enter}')
    expect(send).toHaveBeenCalledWith({ type: 'set_name', name: 'Squad de pagamentos' })
  })

  it('nome vazio não salva, e o mesmo nome fecha sem avisar a sala', async () => {
    const { user, send } = open('Ana', new Scenario())
    await user.click(button('Lontra Calma: mudar o nome da sala'))
    const dialog = screen.getByRole('dialog', { name: 'Nome da sala' })
    await user.clear(within(dialog).getByRole('textbox', { name: 'Nome da sala' }))
    expect(within(dialog).getByRole('button', { name: 'Salvar' })).toBeDisabled()
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome da sala' }), 'Lontra Calma')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(send).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Nome da sala' })).not.toBeInTheDocument()
  })

  it('cancelar descarta o que foi escrito: abrir de novo começa do nome atual', async () => {
    const { user, send } = open('Ana', new Scenario())
    await user.click(button('Lontra Calma: mudar o nome da sala'))
    await user.type(screen.getByRole('textbox', { name: 'Nome da sala' }), ' 2')
    await user.click(button('Cancelar'))
    expect(send).not.toHaveBeenCalled()
    await user.click(button('Lontra Calma: mudar o nome da sala'))
    expect(screen.getByRole('textbox', { name: 'Nome da sala' })).toHaveValue('Lontra Calma')
  })

  it('para os outros o nome é só texto, mesmo com "todos controlam"; quem assumiu no lugar da admin pode trocar', () => {
    const other = open('Bruno', new Scenario())
    expect(noButton(/mudar o nome da sala$/)).not.toBeInTheDocument()
    expect(screen.getByText('Lontra Calma')).toBeInTheDocument()
    other.unmount()
    const everyone = open('Bruno', new Scenario().act('Ana', { type: 'set_control', control: 'everyone' }))
    expect(noButton(/mudar o nome da sala$/)).not.toBeInTheDocument()
    everyone.unmount()
    open('Bruno', new Scenario().focus().drop('Ana'))
    expect(button('Lontra Calma: mudar o nome da sala')).toBeInTheDocument()
  })
})

describe('Ajustes', () => {
  it('liga e desliga "Confirmar antes de sair", e a escolha fica guardada no aparelho', async () => {
    const { user } = open('Bruno', new Scenario().focus())
    await user.click(button('Ajustes'))
    const confirm = screen.getByRole('switch', { name: 'Confirmar antes de sair' })
    expect(confirm).toHaveAttribute('aria-checked', 'false')
    expect(confirm).toHaveAccessibleDescription('Durante o foco, pergunta antes de fechar a aba ou sair da sala.')
    await user.click(confirm)
    expect(confirm).toHaveAttribute('aria-checked', 'true')
    expect(roomPref('confirmLeave')).toBe(true)
    // Já vale para esta sala, sem recarregar.
    await user.keyboard('{Escape}')
    await user.click(button('Sair'))
    expect(screen.getByRole('dialog', { name: 'Sair no meio do foco?' })).toBeInTheDocument()
    await user.click(button('Continuar focando'))
    await user.click(button('Ajustes'))
    await user.click(screen.getByRole('switch', { name: 'Confirmar antes de sair' }))
    expect(roomPref('confirmLeave')).toBe(false)
  })

  it('"Manter a tela ligada" só aparece onde o navegador sabe fazer isso', async () => {
    const first = open('Bruno', new Scenario())
    await first.user.click(button('Ajustes'))
    expect(screen.queryByRole('switch', { name: 'Manter a tela ligada' })).not.toBeInTheDocument()
    first.unmount()

    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: vi.fn() } })
    try {
      const { user } = open('Bruno', new Scenario())
      await user.click(button('Ajustes'))
      const awake = screen.getByRole('switch', { name: 'Manter a tela ligada' })
      expect(awake).toHaveAttribute('aria-checked', 'false')
      expect(awake).toHaveAccessibleDescription('A tela deste aparelho não apaga enquanto a sessão roda. Gasta mais bateria.')
      await user.click(awake)
      expect(awake).toHaveAttribute('aria-checked', 'true')
      expect(roomPref('keepAwake')).toBe(true)
      await user.click(awake)
      expect(roomPref('keepAwake')).toBe(false)
    } finally {
      delete (navigator as { wakeLock?: unknown }).wakeLock
    }
  })

  it('abre o painel com o som ambiente desligado e escolhe um som', async () => {
    const onAmbient = vi.fn()
    const { user } = open('Bruno', new Scenario(), { onAmbient })
    await user.click(button('Ajustes'))
    const panel = screen.getByRole('dialog', { name: 'Ajustes' })
    expect(panel).toHaveFocus()
    expect(within(panel).getByRole('radio', { name: 'Desligado' })).toHaveAttribute('aria-checked', 'true')
    expect(within(panel).getByRole('slider', { name: 'Volume do som ambiente' })).toBeDisabled()
    await user.click(within(panel).getByRole('radio', { name: 'Café' }))
    expect(onAmbient).toHaveBeenCalledWith({ on: true, kind: 'cafe', volume: 0.5 })
  })

  it('com o lo-fi tocando, o painel cita o artista', async () => {
    const { user } = open('Bruno', new Scenario(), { ambient: { on: true, kind: 'lofi', volume: 0.5 } })
    await user.click(button('Ajustes'))
    const panel = screen.getByRole('dialog', { name: 'Ajustes' })
    expect(within(panel).getByRole('radio', { name: 'Lo-fi' })).toHaveAttribute('aria-checked', 'true')
    expect(panel).toHaveTextContent('Lo-fi de HoliznaCC0, em domínio público.')
  })

  it('com a chuva tocando, o painel cita quem gravou', async () => {
    const { user } = open('Bruno', new Scenario(), { ambient: { on: true, kind: 'rain', volume: 0.5 } })
    await user.click(button('Ajustes'))
    expect(screen.getByRole('dialog', { name: 'Ajustes' })).toHaveTextContent('Chuva gravada por Ylmir, em domínio público.')
  })

  it('no computador é um menu sob o botão: a página segue rolando', async () => {
    const { user } = open('Bruno', new Scenario())
    await user.click(button('Ajustes'))
    expect(screen.getByRole('dialog', { name: 'Ajustes' })).toBeInTheDocument()
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('no celular trava o fundo, embaça a página e fecha ao tocar fora do painel', async () => {
    // Só a consulta de tela estreita responde que sim; a do tema escuro, não.
    vi.stubGlobal('matchMedia', (query: string) => ({
      media: query,
      matches: query.includes('max-width'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      const { user, container } = open('Bruno', new Scenario())
      await user.click(button('Ajustes'))
      expect(screen.getByRole('dialog', { name: 'Ajustes' })).toBeInTheDocument()
      expect(document.documentElement.style.overflow).toBe('hidden')
      await user.click(container.querySelector('.scrim')!)
      expect(screen.queryByRole('dialog', { name: 'Ajustes' })).not.toBeInTheDocument()
      expect(document.documentElement.style.overflow).toBe('')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('desliga o som ambiente e muda o volume', async () => {
    const onAmbient = vi.fn()
    const ambient = { on: true, kind: 'rain' as const, volume: 0.5 }
    const { user } = open('Bruno', new Scenario().focus(), { onAmbient, ambient })
    await user.click(button('Ajustes'))
    const volume = screen.getByRole('slider', { name: 'Volume do som ambiente' })
    expect(volume).toHaveValue('50')
    // O jsdom não move o controle deslizante pelo teclado: o valor muda direto.
    fireEvent.change(volume, { target: { value: '55' } })
    expect(onAmbient).toHaveBeenLastCalledWith({ ...ambient, volume: 0.55 })
    await user.click(screen.getByRole('radio', { name: 'Desligado' }))
    expect(onAmbient).toHaveBeenLastCalledWith({ ...ambient, on: false })
  })

  it('liga e desliga os sinais sonoros e os avisos', async () => {
    const onToggleSound = vi.fn()
    const onToggleNotify = vi.fn()
    const { user } = open('Bruno', new Scenario().focus(), { onToggleSound, onToggleNotify, notify: 'on' })
    await user.click(button('Ajustes'))
    const cues = screen.getByRole('switch', { name: 'Sinais sonoros' })
    expect(cues).toHaveAttribute('aria-checked', 'true')
    expect(cues).toHaveAccessibleDescription('Um toque curto quando o foco e a pausa começam.')
    await user.click(cues)
    expect(onToggleSound).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('switch', { name: 'Avisos do navegador' }))
    expect(onToggleNotify).toHaveBeenCalledTimes(1)
  })

  it('com os avisos bloqueados, o interruptor fica desligado e explica onde liberar', async () => {
    const { user } = open('Bruno', new Scenario(), { notify: 'denied' })
    await user.click(button('Ajustes'))
    const alerts = screen.getByRole('switch', { name: 'Avisos do navegador' })
    expect(alerts).toBeDisabled()
    expect(alerts).toHaveAccessibleDescription('Bloqueados neste navegador. Dá para liberar nas configurações do site.')
  })

  it('sem suporte a avisos, a linha some', async () => {
    const { user } = open('Bruno', new Scenario(), { notify: 'unsupported' })
    await user.click(button('Ajustes'))
    expect(screen.queryByRole('switch', { name: 'Avisos do navegador' })).not.toBeInTheDocument()
  })

  it('troca o tema da tela e guarda a escolha', async () => {
    const { user } = open('Bruno', new Scenario())
    await user.click(button('Ajustes'))
    expect(screen.getByRole('radio', { name: 'Sistema' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('radio', { name: 'Escuro' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('pairmodoro:theme')).toBe('dark')
    await user.click(screen.getByRole('radio', { name: 'Sistema' }))
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect(localStorage.getItem('pairmodoro:theme')).toBeNull()
  })

  it('fecha com Esc, devolvendo o foco ao botão, e com um clique fora', async () => {
    const { user } = open('Bruno', new Scenario())
    const trigger = button('Ajustes')
    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Ajustes' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await user.click(screen.getByRole('main'))
    expect(screen.queryByRole('dialog', { name: 'Ajustes' })).not.toBeInTheDocument()
  })
})

describe('Mini janela', () => {
  afterEach(() => {
    delete window.documentPictureInPicture
  })

  it('sem suporte no navegador, o botão não aparece', () => {
    open('Ana', new Scenario().focus())
    expect(noButton('Abrir a mini janela do timer')).not.toBeInTheDocument()
  })

  it('abre com o relógio da sala, e quem mexe no timer pausa por ela', async () => {
    // Um iframe faz as vezes da mini janela: um documento à parte, com janela própria.
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const pip = frame.contentWindow as Window
    const pipDoc = pip.document
    const requestWindow = vi.fn(async () => pip)
    window.documentPictureInPicture = { requestWindow, window: null }

    const { user, send } = open('Ana', new Scenario().focus(60_000))
    await user.click(button('Abrir a mini janela do timer'))
    expect(requestWindow).toHaveBeenCalledWith({ width: 320, height: 200 })
    const mini = within(pipDoc.body)
    expect(await mini.findByRole('timer')).toHaveTextContent('24:00')
    expect(mini.getByText('Ciclo 1 de 4')).toBeInTheDocument()
    expect(pipDoc.title).toBe('Lontra Calma')
    await user.click(mini.getByRole('button', { name: 'Pausar para todos' }))
    expect(send).toHaveBeenCalledWith({ type: 'pause' })
  })
})

describe('Sala de demonstração', () => {
  const extras = { banner: <p>faixa da demonstração</p>, guide: <p>cartão-guia</p>, finale: <p>cartão do fim</p> }

  it('mostra a faixa e o cartão-guia no foco e na pausa', () => {
    const { unmount } = open('Ana', new Scenario().focus(), extras)
    expect(screen.getByText('faixa da demonstração')).toBeInTheDocument()
    expect(screen.getByText('cartão-guia')).toBeInTheDocument()
    expect(screen.queryByText('cartão do fim')).not.toBeInTheDocument()
    unmount()
    open('Ana', new Scenario().break(), extras)
    expect(screen.getByText('cartão-guia')).toBeInTheDocument()
  })

  it('no fim, mostra o guia e o cartão do fim', () => {
    open('Ana', new Scenario().ended(), extras)
    expect(screen.getByText('cartão-guia')).toBeInTheDocument()
    expect(screen.getByText('cartão do fim')).toBeInTheDocument()
    // A demonstração some com a página: o aviso dos 7 dias não vale para ela.
    expect(screen.queryByText(/expira depois de 7 dias/)).not.toBeInTheDocument()
  })

  it('a sala de verdade não tem nada disso', () => {
    open('Ana', new Scenario().focus())
    expect(screen.queryByText('faixa da demonstração')).not.toBeInTheDocument()
  })
})
