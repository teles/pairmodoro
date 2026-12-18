import preview from '../../.storybook/preview'
import { Logo } from './Logo'

const meta = preview.meta({
  title: 'Design/Logo',
  component: Logo,
  tags: ['autodocs'],
  argTypes: { tone: { control: 'inline-radio', options: ['tomato', 'white'] } },
})

export const Tomato = meta.story()

/** Sobre o fundo tomate, o quadrado fica branco e o relógio, tomate. */
export const White = meta.story({
  args: { tone: 'white' },
  decorators: [
    (Story) => (
      <div className="rounded-xl bg-tomato p-8">
        <Story />
      </div>
    ),
  ],
})
