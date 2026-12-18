import { fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import { Scenario } from '../test/scenario'
import { JoinScreen } from './JoinScreen'

const meta = preview.meta({
  title: 'Telas/Antessala',
  component: JoinScreen,
  parameters: { layout: 'fullscreen' },
  args: { initial: null, onJoin: fn() },
})

function from(scenario: Scenario) {
  return { preview: scenario.preview(), now: scenario.now }
}

/** Quem recebe o link vê a sala antes de entrar: quem está lá e em que ponto do ciclo. */
export const BeforeStart = meta.story({ args: from(new Scenario({ people: 3 }).prepare()) })

export const DuringFocus = meta.story({ args: from(new Scenario().focus()) })

export const DuringBreak = meta.story({ args: from(new Scenario().break()) })

/** Quem já usou o Pairmodoro neste navegador volta com o mesmo apelido. */
export const Returning = meta.story({
  args: { ...from(new Scenario({ people: 2 }).focus()), initial: { name: 'Mari', color: 'purple' } },
})
