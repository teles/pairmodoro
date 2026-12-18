import { AVATAR_COLORS, MAX_NAME_LENGTH, type AvatarColor } from '@shared/protocol'

const KEY = 'pairmodoro:key'
const PROFILE = 'pairmodoro:profile'
const JOINED = 'pairmodoro:joined:'

export interface Profile {
  name: string
  color: AvatarColor
}

function randomKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Chave secreta deste navegador. É ela que faz a sala reconhecer a mesma
 * pessoa depois de um recarregamento, sem precisar de conta.
 */
export function browserKey(): string {
  let key = localStorage.getItem(KEY)
  if (!key || key.length < 16) {
    key = randomKey()
    localStorage.setItem(KEY, key)
  }
  return key
}

export function loadProfile(): Profile | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE) ?? 'null') as Partial<Profile> | null
    if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) return null
    const color = AVATAR_COLORS.includes(raw.color as AvatarColor) ? (raw.color as AvatarColor) : 'tomato'
    return { name: raw.name.slice(0, MAX_NAME_LENGTH), color }
  } catch {
    return null
  }
}

export function saveProfile(profile: Profile): void {
  localStorage.setItem(PROFILE, JSON.stringify(profile))
}

/** Lembra, só nesta aba, que a pessoa já passou pela antessala desta sala. */
export function markJoined(slug: string, joined: boolean): void {
  if (joined) sessionStorage.setItem(JOINED + slug, '1')
  else sessionStorage.removeItem(JOINED + slug)
}

export function hasJoined(slug: string): boolean {
  return sessionStorage.getItem(JOINED + slug) === '1'
}

/** Primeira cor que ninguém na sala está usando. */
export function suggestColor(taken: AvatarColor[]): AvatarColor {
  return AVATAR_COLORS.find((color) => !taken.includes(color)) ?? 'tomato'
}
