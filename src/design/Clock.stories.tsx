import { useEffect, useState } from 'react'
import preview from '../../.storybook/preview'
import { Clock } from './Clock'
import { TimerRing } from './TimerRing'

const meta = preview.meta({
  title: 'Design/Clock',
  component: Clock,
  tags: ['autodocs'],
  args: { value: '24:59', className: 'text-8xl' },
})

export const Default = meta.story()

/**
 * Do "1" estreito ao "0" largo, todos os dígitos ocupam o mesmo espaço:
 * as linhas ficam alinhadas e o relógio não treme na contagem.
 */
export const SameWidth = meta.story({
  render: () => (
    <div className="grid gap-1">
      {['11:11', '00:00', '08:07', '24:59'].map((value) => (
        <Clock key={value} value={value} className="bg-tomato-tint text-7xl" />
      ))}
    </div>
  ),
})

/** Contagem ao vivo dentro do anel, para ver que o relógio fica parado no centro. */
export const Counting = meta.story({
  render: function Render() {
    const [left, setLeft] = useState(75)
    useEffect(() => {
      const id = setInterval(() => setLeft((value) => (value > 0 ? value - 1 : 75)), 1000)
      return () => clearInterval(id)
    }, [])
    const value = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`
    return (
      <div className="rounded-xl bg-tomato p-10">
        <TimerRing progress={1 - left / 75} className="w-72">
          <Clock value={value} className="text-[5.75rem] text-white" />
        </TimerRing>
      </div>
    )
  },
})
