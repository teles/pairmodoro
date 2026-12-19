import preview from '../../.storybook/preview'
import { Logo } from './Logo'

const meta = preview.meta({
  title: 'Design/Logo',
  component: Logo,
  tags: ['autodocs'],
  argTypes: { tone: { control: 'inline-radio', options: ['tomato', 'white'] } },
})

/** O par de tomates e o nome: "Pair" na cor do texto do tema, "modoro" sempre tomate. */
export const Tomato = meta.story()

/** Sobre o fundo tomate (a tela de foco no tema claro), os tomates e o nome ficam brancos. */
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
