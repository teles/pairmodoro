import { fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import { InstallGuide } from './InstallGuide'

const meta = preview.meta({
  title: 'Telas/Instalar no iPhone',
  component: InstallGuide,
  parameters: { layout: 'fullscreen' },
  args: { open: true, onClose: fn() },
})

/** O Safari não deixa site nenhum oferecer a instalação: estes são os passos dele. */
export const Open = meta.story()
