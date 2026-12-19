import { fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import { InstallGuide } from './InstallGuide'

const meta = preview.meta({
  title: 'Telas/Instalar o app',
  component: InstallGuide,
  parameters: { layout: 'fullscreen' },
  args: { platform: 'ios', open: true, onClose: fn() },
})

/** O Safari não deixa site nenhum oferecer a instalação: estes são os passos dele. */
export const Open = meta.story()

/** No Android, enquanto o navegador não libera a janela dele, o caminho é pelo menu. */
export const Android = meta.story({ args: { platform: 'android' } })
