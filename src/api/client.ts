import createClient from 'openapi-fetch'
import type { RhythmId } from '@shared/protocol'
import type { RoomPreview } from '@shared/preview'
import type { components, paths } from './schema'

// O tipo gerado do OpenAPI e o tipo usado pelas regras da sala precisam bater.
// Se um dos dois mudar sozinho, a linha abaixo deixa de compilar.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never
export const previewMatchesContract: Same<components['schemas']['RoomPreview'], RoomPreview> = true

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
  source?: 'habit' | 'new'
}): Promise<components['schemas']['CreatedRoom']> {
  try {
    const { data, error } = await client.POST('/api/rooms', { body: input })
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
