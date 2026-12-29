import createClient from 'openapi-fetch'
import type { Origin, RhythmId } from '@shared/protocol'
import type { RoomPreview } from '@shared/preview'
import { loadOrigin } from '../room/origin'
import type { components, paths } from './schema'

// O tipo gerado do OpenAPI e o tipo usado pelas regras da sala precisam bater.
// Se um dos dois mudar sozinho, a linha abaixo deixa de compilar.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never
export const previewMatchesContract: Same<components['schemas']['RoomPreview'], RoomPreview> = true
export const originsMatchContract: Same<NonNullable<components['schemas']['CreateRoomRequest']['origin']>, Origin> = true

export type Locale = components['schemas']['Locale']
export type ApiErrorCode = components['schemas']['Error']['error']

const client = createClient<paths>({ baseUrl: '/' })

export class ApiError extends Error {
  readonly code: ApiErrorCode | 'network'
  constructor(code: ApiErrorCode | 'network') {
    super(code)
    this.name = 'ApiError'
    this.code = code
  }
}

function fail(error: { error: ApiErrorCode } | undefined): never {
  throw new ApiError(error?.error ?? 'network')
}

export async function createRoom(input: {
  rhythm: RhythmId
  locale: Locale
  ownerKey: string
  goal?: string
  /** Nome escolhido para a sala. Sem ele, o servidor sorteia um. */
  name?: string
  source?: 'habit' | 'new'
}): Promise<components['schemas']['CreatedRoom']> {
  // De onde veio a visita (Product Hunt, LinkedIn…), guardado na aba ao abrir o site.
  const origin = loadOrigin()
  try {
    const { data, error } = await client.POST('/api/rooms', { body: origin ? { ...input, origin } : input })
    return data ?? fail(error)
  } catch (cause) {
    if (cause instanceof ApiError) throw cause
    throw new ApiError('network')
  }
}

/** `null` quando a sala não existe ou já expirou. */
export async function getRoomPreview(slug: string, signal?: AbortSignal): Promise<RoomPreview | null> {
  try {
    const { data, error, response } = await client.GET('/api/rooms/{slug}', {
      params: { path: { slug } },
      signal,
    })
    if (response.status === 404) return null
    return data ?? fail(error)
  } catch (cause) {
    if (cause instanceof ApiError) throw cause
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError('network')
  }
}

export function roomSocketUrl(slug: string): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${location.host}/api/rooms/${slug}/ws`
}

export type PushTarget = components['schemas']['PushTarget']
export type ReminderRequest = components['schemas']['ReminderRequest']

/** Avisos com a página fechada. Todos tratam falha de rede como erro, menos a chave. */
async function call<T>(run: () => Promise<{ data?: T; error?: { error: ApiErrorCode }; response: Response }>): Promise<T | undefined> {
  try {
    const { data, error, response } = await run()
    if (!response.ok) fail(error)
    return data
  } catch (cause) {
    if (cause instanceof ApiError) throw cause
    throw new ApiError('network')
  }
}

/** A chave pública VAPID, ou `null` se o servidor está sem avisos com a página fechada. */
export async function getPushKey(): Promise<string | null> {
  try {
    const { data } = await client.GET('/api/push/key')
    return data?.publicKey ?? null
  } catch {
    return null
  }
}

export async function subscribeRoomPush(slug: string, body: components['schemas']['RoomPushRequest']): Promise<void> {
  await call(() => client.POST('/api/rooms/{slug}/push', { params: { path: { slug } }, body }))
}

export async function unsubscribeRoomPush(slug: string, key: string): Promise<void> {
  await call(() => client.DELETE('/api/rooms/{slug}/push', { params: { path: { slug } }, body: { key } }))
}

export async function createReminder(body: ReminderRequest): Promise<string> {
  const data = await call(() => client.POST('/api/reminders', { body }))
  return data?.id ?? fail(undefined)
}

/** `false` se o lembrete não existe mais no servidor (e precisa ser criado de novo). */
export async function updateReminder(id: string, body: ReminderRequest): Promise<boolean> {
  try {
    await call(() => client.PUT('/api/reminders/{id}', { params: { path: { id } }, body }))
    return true
  } catch (cause) {
    if (cause instanceof ApiError && cause.code === 'not_found') return false
    throw cause
  }
}

export async function deleteReminder(id: string): Promise<void> {
  await call(() => client.DELETE('/api/reminders/{id}', { params: { path: { id } } }))
}

export async function markReminderDone(id: string, day: string): Promise<void> {
  await call(() => client.POST('/api/reminders/{id}/done', { params: { path: { id } }, body: { day } }))
}
