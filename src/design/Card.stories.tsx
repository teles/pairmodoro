import preview from '../../.storybook/preview'
import { Card, CardHeader } from './Card'
import { Chip } from './Chip'

const meta = preview.meta({
  title: 'Design/Card',
  component: Card,
  tags: ['autodocs'],
  argTypes: {
    tone: { control: 'inline-radio', options: ['plain', 'cream'] },
    padding: { control: 'inline-radio', options: ['md', 'lg'] },
  },
})

export const Plain = meta.story({
  render: (args) => (
    <Card {...args} className="w-96">
      <CardHeader title="Pessoas" aside={<Chip tone="tomato">4 de 8</Chip>} />
      <p className="text-ink-soft">Ainda cabem 4 pessoas. Mande o link para convidar.</p>
    </Card>
  ),
})

/** O tom creme é o do cartão que fica sobre o fundo tomate do foco. */
export const OnTomato = meta.story({
  args: { tone: 'cream' },
  render: (args) => (
    <div className="rounded-xl bg-tomato p-8">
      <Card {...args} className="w-96">
        <CardHeader title="Na sala agora" aside={<Chip tone="white">4 pessoas</Chip>} />
        <p className="text-ink-soft">Chat fechado durante o foco. Ele abre na pausa.</p>
      </Card>
    </div>
  ),
})
