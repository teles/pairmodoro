import { isValidSlug } from '@shared/names'

const RECENT = 'pairmodoro:recent'
/** Quantas salas a página inicial oferece para voltar. */
export const MAX_RECENT = 3

/** Uma sala em que a pessoa esteve neste navegador. Só o endereço e o nome: o resto vem da prévia. */
export interface RecentRoom {
  slug: string
  name: string
  /** Última vez que a pessoa esteve nela, em milissegundos. */
  at: number
}

function valid(item: unknown): item is RecentRoom {
  if (!item || typeof item !== 'object') return false
  const { slug, name, at } = item as Partial<RecentRoom>
  return typeof slug === 'string' && isValidSlug(slug) && typeof name === 'string' && typeof at === 'number'
}

/** As salas mais recentes primeiro. Lixo guardado por outra versão é ignorado. */
export function loadRecent(): RecentRoom[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT) ?? '[]')
    return Array.isArray(raw) ? raw.filter(valid).slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

function save(rooms: RecentRoom[]): void {
  try {
    if (rooms.length === 0) localStorage.removeItem(RECENT)
    else localStorage.setItem(RECENT, JSON.stringify(rooms.slice(0, MAX_RECENT)))
  } catch {
    // Sem espaço ou sem permissão: a lista é só uma conveniência.
  }
}

/** Põe a sala no topo da lista, ao entrar nela. */
export function rememberRoom(room: { slug: string; name: string }, now = Date.now()): void {
  save([{ slug: room.slug, name: room.name, at: now }, ...loadRecent().filter((item) => item.slug !== room.slug)])
}

/** Tira a sala da lista: a pessoa saiu de vez, foi removida ou a sala acabou. */
export function forgetRoom(slug: string): void {
  const rooms = loadRecent()
  if (rooms.some((item) => item.slug === slug)) save(rooms.filter((item) => item.slug !== slug))
}
