import { ArrowRight, Play } from 'lucide-react'
import { fn } from 'storybook/test'
import preview from '../../.storybook/preview'
import { Button } from './Button'

const meta = preview.meta({
  title: 'Design/Button',
  component: Button,
  tags: ['autodocs'],
  args: { children: 'Começar foco', onClick: fn() },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'outline', 'soft', 'inverse', 'glass'] },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    icon: { control: false },
    trailingIcon: { control: false },
  },
})

/** A ação principal da tela. Só uma por tela. */
export const Primary = meta.story({
  args: { variant: 'primary', size: 'lg', icon: <Play className="size-5 fill-current" aria-hidden="true" /> },
})

export const Secondary = meta.story({ args: { variant: 'secondary', children: 'Agora não' } })

export const Outline = meta.story({ args: { variant: 'outline', children: 'Pausar para todos' } })

export const Soft = meta.story({ args: { variant: 'soft', children: 'Copiar link' } })

export const WithTrailingIcon = meta.story({
  args: {
    variant: 'primary',
    size: 'lg',
    children: 'Criar sala',
    trailingIcon: <ArrowRight className="size-5" aria-hidden="true" />,
  },
})

export const Disabled = meta.story({ args: { variant: 'primary', size: 'lg', disabled: true } })

/** Sobre o fundo tomate, o botão é branco (`inverse`) ou translúcido (`glass`). */
export const OnTomato = meta.story({
  render: (args) => (
    <div className="flex gap-3 rounded-xl bg-tomato p-8">
      <Button {...args} variant="inverse">
        Volto já
      </Button>
      <Button {...args} variant="glass">
        Agora não
      </Button>
    </div>
  ),
})

export const Sizes = meta.story({
  render: (args) => (
    <div className="flex items-center gap-3">
      <Button {...args} variant="primary" size="sm">
        Pequeno
      </Button>
      <Button {...args} variant="primary" size="md">
        Médio
      </Button>
      <Button {...args} variant="primary" size="lg">
        Grande
      </Button>
    </div>
  ),
})
