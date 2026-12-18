import preview from '../../.storybook/preview'
import { Clock } from './Clock'
import { TimerRing } from './TimerRing'

const meta = preview.meta({
  title: 'Design/TimerRing',
  component: TimerRing,
  tags: ['autodocs'],
  args: { progress: 0.28, children: <Clock value="18:00" className="text-7xl text-white" /> },
  argTypes: {
    progress: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    children: { control: false },
  },
  decorators: [
    (Story) => (
      <div className="rounded-xl bg-tomato p-10">
        <Story />
      </div>
    ),
  ],
})

/** O anel esvazia conforme o foco passa. */
export const Running = meta.story()

export const AlmostDone = meta.story({ args: { progress: 0.94 } })

/** Relógio parado: o anel fica apagado. */
export const Paused = meta.story({ args: { paused: true } })
