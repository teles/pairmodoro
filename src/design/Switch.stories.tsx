import { useState } from 'react'
import preview from '../../.storybook/preview'
import { Switch } from './Switch'

const meta = preview.meta({
  title: 'Design/Switch',
  component: Switch,
  tags: ['autodocs'],
  args: { checked: true, onChange: () => {}, 'aria-label': 'Sinais sonoros' },
  render: function Render(args) {
    const [checked, setChecked] = useState(args.checked)
    return <Switch {...args} checked={checked} onChange={setChecked} />
  },
})

/** Ligado é tomate; desligado, cinza. O nome vem de `aria-label` ou `aria-labelledby`. */
export const On = meta.story()

export const Off = meta.story({ args: { checked: false } })

/** Avisos bloqueados no navegador: o interruptor fica desligado e não troca. */
export const Disabled = meta.story({ args: { checked: false, disabled: true } })
