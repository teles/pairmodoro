import { fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import { Avatar } from './Avatar'
import { Button } from './Button'
import { Notice } from './Notice'

const meta = preview.meta({
  title: 'Design/Notice',
  component: Notice,
  tags: ['autodocs'],
  argTypes: { icon: { control: false }, actions: { control: false } },
  decorators: [
    (Story) => (
      <div className="w-[720px] max-w-full">
        <Story />
      </div>
    ),
  ],
})

/** Pedido de um participante: o admin decide. */
export const Request = meta.story({
  args: {
    icon: <Avatar name="Diego" color="green" size="sm" />,
    title: 'Diego pediu uma pausa para todos',
    actions: (
      <>
        <Button variant="primary" onClick={fn()}>
          Pausar
        </Button>
        <Button variant="secondary" onClick={fn()}>
          Agora não
        </Button>
      </>
    ),
  },
})

/** O aviso forte dos últimos 30 segundos da pausa. */
export const Warning = meta.story({
  args: {
    tone: 'tomato',
    role: 'alert',
    title: 'O foco 2 de 4 começa em 30 segundos',
    actions: (
      <Button variant="inverse" onClick={fn()}>
        +5 min
      </Button>
    ),
  },
})

export const WithBody = meta.story({
  args: {
    title: 'Reconectando…',
    body: 'O relógio continua rodando na sala. Você volta no ponto certo.',
  },
})
