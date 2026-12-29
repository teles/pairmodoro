import { useSyncExternalStore } from 'react'

/**
 * Preferências de quem está olhando que valem em qualquer sala e ficam neste navegador:
 * manter a tela ligada e confirmar antes de sair. As duas começam desligadas.
 */
export type RoomPref = 'keepAwake' | 'confirmLeave'

const STORAGE: Record<RoomPref, string> = {
  keepAwake: 'pairmodoro:keep-awake',
  confirmLeave: 'pairmodoro:confirm-leave',
}

const listeners = new Set<() => void>()
/** Sem armazenamento (navegação privada mais restrita), a escolha vale até recarregar. */
const memory: Partial<Record<RoomPref, boolean>> = {}

export function roomPref(pref: RoomPref): boolean {
  const kept = memory[pref]
  if (kept !== undefined) return kept
  try {
    return localStorage.getItem(STORAGE[pref]) === 'on'
  } catch {
    return false
  }
}

export function setRoomPref(pref: RoomPref, on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE[pref], 'on')
    else localStorage.removeItem(STORAGE[pref])
    delete memory[pref]
  } catch {
    memory[pref] = on
  }
  for (const listener of listeners) listener()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  // Outra aba mudou a preferência: esta acompanha.
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key === null || Object.values(STORAGE).includes(event.key)) onChange()
  }
  window.addEventListener('storage', fromOtherTab)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', fromOtherTab)
  }
}

/** A preferência e como mudá-la. Quem usa em outro ponto da tela acompanha a mudança. */
export function useRoomPref(pref: RoomPref): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    subscribe,
    () => roomPref(pref),
    () => false,
  )
  return [on, (next) => setRoomPref(pref, next)]
}
