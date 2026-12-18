import preview from '../../.storybook/preview'
import { Home } from './Home'

const meta = preview.meta({
  title: 'Telas/Início',
  component: Home,
  parameters: { layout: 'fullscreen' },
})

/** A porta de entrada: criar uma sala ou colar o link de uma que já existe. */
export const Default = meta.story()

/** Em desenvolvimento aparece também o ritmo de segundos, para ver uma sessão inteira em dois minutos. */
export const WithDemoRhythm = meta.story({ args: { demoRhythm: true } })
