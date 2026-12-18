import { fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import { Scenario } from '../test/scenario'
import { PageNotFound, RoomError, RoomFull, RoomKicked, RoomLoading, RoomMissing } from './ClosedScreen'

const meta = preview.meta({
  title: 'Telas/Becos sem saída',
  parameters: { layout: 'fullscreen' },
})

/** Sala sem conta some depois de 24 horas sem uso. */
export const Expired = meta.story({ render: () => <RoomMissing /> })

/** Oito pessoas é o limite. A tela se atualiza sozinha quando abre vaga. */
export const Full = meta.story({
  render: () => <RoomFull preview={new Scenario({ people: 8 }).focus().preview()} />,
})

export const Kicked = meta.story({ render: () => <RoomKicked onRejoin={fn()} /> })

export const ConnectionError = meta.story({ render: () => <RoomError onRetry={fn()} /> })

export const NotFound = meta.story({ render: () => <PageNotFound /> })

export const Loading = meta.story({ render: () => <RoomLoading /> })
