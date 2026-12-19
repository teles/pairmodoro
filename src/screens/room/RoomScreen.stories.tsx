import { fn } from 'storybook/test'
import preview from '../../../.storybook/preview'
import { Scenario } from '../../test/scenario'
import { RoomScreen } from './RoomScreen'

const meta = preview.meta({
  title: 'Telas/Sala',
  component: RoomScreen,
  parameters: { layout: 'fullscreen' },
  args: {
    shareUrl: 'https://pairmodoro.com/r/lontra-calma-k7m2xq',
    sound: true,
    send: fn(),
    onLeave: fn(),
    onToggleSound: fn(),
  },
})

/** Estado da sala visto por uma pessoa, num instante. */
function seenBy(who: string, scenario: Scenario) {
  return { state: scenario.state, you: scenario.id(who), now: scenario.now }
}

/** Antes de começar: o admin chama o grupo, escolhe o ritmo e dá a partida. */
export const LobbyAdmin = meta.story({ args: seenBy('Ana', new Scenario().prepare()) })

/** Quem não é admin vê as escolhas da sala, mas não troca. */
export const LobbyParticipant = meta.story({ args: seenBy('Bruno', new Scenario().prepare()) })

/** Sala recém-criada: só o admin, sem tarefa. */
export const LobbyAlone = meta.story({ args: seenBy('Ana', new Scenario({ people: 1 })) })

/** Foco é silêncio: relógio grande, tarefas de cada um e chat fechado. */
export const FocusAdmin = meta.story({ args: seenBy('Ana', new Scenario().focus()) })

/** O participante não pausa: ele pede. */
export const FocusParticipant = meta.story({ args: seenBy('Bruno', new Scenario().focus()) })

/** Com o controle em "Todos", qualquer pessoa pausa e pula. */
export const FocusEveryoneControls = meta.story({
  args: seenBy('Bruno', new Scenario().prepare().act('Ana', { type: 'set_control', control: 'everyone' }).focus()),
})

export const FocusPauseRequest = meta.story({
  args: seenBy('Ana', new Scenario().focus().act('Diego', { type: 'request', kind: 'pause' })),
})

export const FocusPaused = meta.story({
  args: seenBy('Bruno', new Scenario().focus().act('Ana', { type: 'pause' }).wait(90_000)),
})

/** O admin caiu: a pessoa mais antiga na sala assume o relógio até ele voltar. */
export const FocusAdminOffline = meta.story({
  args: seenBy('Bruno', new Scenario().focus().drop('Ana').wait(20_000)),
})

export const FocusSomeoneAway = meta.story({
  args: seenBy(
    'Ana',
    new Scenario().focus().act('Carla', { type: 'away', on: true }).act('Bruno', { type: 'toggle_done' }),
  ),
})

export const FocusLastCycle = meta.story({
  args: seenBy('Ana', new Scenario({ rhythm: 'short' }).focus(12 * 60_000)),
})

/** Do segundo foco em diante, a conversa das pausas fica à vista, só para leitura. */
export const FocusWithChat = meta.story({
  args: seenBy('Bruno', new Scenario().break(0).wait(5 * 60_000).wait(7 * 60_000)),
})

/** Antessala com os avisos do navegador já ligados. */
export const LobbyNotifyOn = meta.story({
  args: { ...seenBy('Ana', new Scenario().prepare()), notify: 'on' },
})

export const Reconnecting = meta.story({
  args: { ...seenBy('Bruno', new Scenario().focus()), reconnecting: true },
})

/** Pausa é social: check-in rápido, chat aberto e contagem para o próximo foco. */
export const BreakAdmin = meta.story({ args: seenBy('Ana', new Scenario().break()) })

export const BreakParticipant = meta.story({ args: seenBy('Diego', new Scenario().break()) })

/** Última pausa: quando zerar, vem o resumo. */
export const BreakFinal = meta.story({ args: seenBy('Ana', new Scenario({ rhythm: 'short' }).break()) })

/** Últimos 30 segundos: o aviso sobe e ainda dá para pedir mais 5 minutos. */
export const BreakWarning = meta.story({ args: seenBy('Ana', new Scenario().warning()) })

export const BreakExtendRequest = meta.story({
  args: seenBy('Ana', new Scenario().break().act('Carla', { type: 'request', kind: 'extend' })),
})

/** Fim da sessão: o que o grupo fez e se a meta foi atingida. */
export const EndedAdmin = meta.story({ args: seenBy('Ana', new Scenario().ended()) })

export const EndedGoalReached = meta.story({
  args: seenBy('Bruno', new Scenario().ended().act('Ana', { type: 'set_goal_result', result: 'reached' })),
})

/** Sem meta nem tarefas, o resumo fica só com os números. */
export const EndedBare = meta.story({
  args: seenBy(
    'Ana',
    (() => {
      const scenario = new Scenario({ rhythm: 'short', people: 2 }).act('Ana', { type: 'start' })
      return scenario.wait(25 * 60_000).wait(5 * 60_000)
    })(),
  ),
})
