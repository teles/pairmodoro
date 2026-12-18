import type { AvatarColor } from '@shared/protocol'

/** Classe de fundo de cada cor de avatar. */
export const AVATAR_BACKGROUNDS: Record<AvatarColor, string> = {
  tomato: 'bg-avatar-tomato',
  blue: 'bg-avatar-blue',
  orange: 'bg-avatar-orange',
  green: 'bg-avatar-green',
  purple: 'bg-avatar-purple',
  pink: 'bg-avatar-pink',
  cyan: 'bg-avatar-cyan',
  brown: 'bg-avatar-brown',
}

/** Primeira letra do apelido, em maiúscula. Conta emoji e acento como uma letra só. */
export function initialOf(name: string): string {
  const first = Array.from(name.trim())[0]
  return first ? first.toLocaleUpperCase() : '?'
}
