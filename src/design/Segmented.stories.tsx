import { useState } from 'react'
import preview from '../../.storybook/preview'
import { Segmented } from './Segmented'

const RHYTHMS = [
  { value: '25-5', label: '25 / 5' },
  { value: '50-10', label: '50 / 10' },
]

const meta = preview.meta({
  title: 'Design/Segmented',
  component: Segmented,
  tags: ['autodocs'],
  args: { label: 'Ritmo da sala', value: '25-5', options: RHYTHMS },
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
