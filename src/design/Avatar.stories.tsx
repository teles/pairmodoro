import { AVATAR_COLORS } from '@shared/protocol'
import preview from '../../.storybook/preview'
import { Avatar, AvatarStack } from './Avatar'

const meta = preview.meta({
  title: 'Design/Avatar',
  component: Avatar,
  tags: ['autodocs'],
  args: { name: 'Ana', color: 'tomato' },
  argTypes: {
    color: { control: 'select', options: AVATAR_COLORS },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
  },
})

export const Default = meta.story()

/** Cada pessoa mantém a mesma cor do começo ao fim da sessão. */
export const Colors = meta.story({
  render: () => (
    <div className="flex gap-3">
      {AVATAR_COLORS.map((color, index) => (
        <Avatar key={color} name={'ABCDEFGH'[index]} color={color} />
      ))}
    </div>
  ),
})

/** Quem perdeu a conexão aparece apagado. */
export const Dimmed = meta.story({ args: { dimmed: true } })

export const Stack = meta.story({
  render: () => (
    <AvatarStack
      people={[
        { name: 'Ana', color: 'tomato' },
        { name: 'Bruno', color: 'blue' },
        { name: 'Carla', color: 'orange' },
        { name: 'Diego', color: 'green' },
      ]}
    />
  ),
})
