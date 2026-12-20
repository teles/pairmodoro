import preview from '../../.storybook/preview'
import { Tomato } from './Tomato'

const meta = preview.meta({
  title: 'Design/Tomato',
  component: Tomato,
  tags: ['autodocs'],
  args: { className: 'size-10' },
  argTypes: { ripeness: { control: { type: 'range', min: 0, max: 1, step: 0.05 } } },
})

/** O tomate colhido, na cesta da sala. */
export const Ripe = meta.story()

/** O tomate do foco em andamento amadurece com o relógio: verde no começo, maduro no fim. */
export const Ripening = meta.story({
  render: () => (
    <div className="flex items-center gap-3">
      {[0, 0.25, 0.5, 0.75, 1].map((ripeness) => (
        <Tomato key={ripeness} ripeness={ripeness} className="size-10" />
      ))}
    </div>
  ),
})
