import preview from '../../.storybook/preview'
import { TextField } from './TextField'

const meta = preview.meta({
  title: 'Design/TextField',
  component: TextField,
  tags: ['autodocs'],
  args: { label: 'Seu apelido', placeholder: 'Ex.: Ana, Dev_Lucas, Mari' },
  argTypes: {
    tone: { control: 'inline-radio', options: ['tint', 'gray', 'glass'] },
    size: { control: 'inline-radio', options: ['md', 'lg'] },
  },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
})

export const Default = meta.story()

export const Gray = meta.story({
  args: { tone: 'gray', label: 'No que você vai focar neste ciclo?', placeholder: 'Ex.: Revisar PR do carrinho' },
})

export const WithHint = meta.story({ args: { hint: 'É como o grupo vai ver você na sala.' } })

export const WithError = meta.story({ args: { error: 'Escreva um apelido para entrar.' } })

/** Campo que pode ficar vazio: o aviso vai na ponta do rótulo. */
export const Optional = meta.story({
  args: {
    label: 'Nome da sala',
    labelAside: 'opcional',
    placeholder: 'Ex.: Time de design',
    hint: 'Sem nome, a gente sorteia um, tipo Lontra Calma.',
  },
})

/** Campo translúcido, para o painel tomate do Início. */
export const Glass = meta.story({
  args: { tone: 'glass', label: 'Link da sala', hideLabel: true, placeholder: 'https://.../r/lontra-calma-k7m2xq' },
  decorators: [
    (Story) => (
      <div className="rounded-xl bg-tomato p-8">
        <Story />
      </div>
    ),
  ],
})
