import { Check } from 'lucide-react'
import preview from '../../.storybook/preview'
import { Chip } from './Chip'

const meta = preview.meta({
  title: 'Design/Chip',
  component: Chip,
  tags: ['autodocs'],
  args: { children: 'Focando' },
  argTypes: {
    tone: { control: 'inline-radio', options: ['tomato', 'solid', 'go', 'break', 'neutral', 'white'] },
    dot: { control: 'inline-radio', options: [undefined, 'tomato', 'go', 'break', 'neutral', 'white'] },
    icon: { control: false },
  },
})

export const Default = meta.story({ args: { tone: 'neutral', dot: 'go' } })

/** Os estados que uma pessoa pode ter na lista da sala. */
export const Status = meta.story({
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Chip tone="solid">admin</Chip>
      <Chip tone="neutral">você</Chip>
      <Chip tone="neutral" dot="go">
        Focando
      </Chip>
      <Chip tone="tomato" icon={<Check className="size-3" aria-hidden="true" />}>
        Concluiu
      </Chip>
      <Chip tone="break" dot="break">
        Volta já
      </Chip>
      <Chip tone="neutral" dot="neutral">
        Sem conexão
      </Chip>
      <Chip tone="go">Terminou</Chip>
    </div>
  ),
})

/** Sobre o tomate, o rótulo da fase vai numa pílula branca com texto escuro. */
export const OnTomato = meta.story({
  render: () => (
    <div className="rounded-xl bg-tomato p-8">
      <Chip tone="white" dot="tomato" size="md">
        Foco
      </Chip>
    </div>
  ),
})
