import { useState } from 'react'
import preview from '../../.storybook/preview'
import { Segmented } from './Segmented'

const RHYTHMS = [
  { value: 'short', label: 'Curta' },
  { value: 'long', label: 'Longa' },
]

const meta = preview.meta({
  title: 'Design/Segmented',
  component: Segmented,
  tags: ['autodocs'],
  args: { label: 'Ritmo da sala', value: 'long', options: RHYTHMS },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="w-80">
        <Segmented {...args} value={value} onChange={setValue} />
      </div>
    )
  },
})

/** Seletor retangular: a escolha fica tomate, as outras cinza claro. */
export const Default = meta.story()

export const Large = meta.story({ args: { size: 'lg' } })

/** Quem não é admin vê a escolha, mas não troca. */
export const ReadOnly = meta.story({ args: { readOnly: true } })
