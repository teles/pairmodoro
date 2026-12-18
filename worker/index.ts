/**
 * Porta HTTP da API (contrato em `openapi/pairmodoro.yaml`). O site em si sai dos
 * assets estáticos: o Worker só é chamado para `/api/*`.
 */
import { isValidSlug, roomCandidates, type NameLocale } from '../shared/names.ts'
import type { RhythmId } from '../shared/protocol.ts'
import { isRhythmAllowed, isRhythmId, MAX_KEY_LENGTH } from './events.ts'
import { fail, json } from './http.ts'

export { Room } from './room.ts'

const LOCALES: readonly NameLocale[] = ['pt-BR', 'en', 'es']
const MIN_KEY_LENGTH = 16
const MAX_BODY_BYTES = 1024
const ROOM_PATH = /^\/api\/rooms\/([^/]+)(\/ws)?$/

interface CreateRoomInput {
  rhythm: RhythmId
  locale: NameLocale
  ownerKey: string
}

/** Lê o corpo com teto de tamanho: um pedido gigante não chega a ocupar a memória. */
async function readText(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return null
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for await (const chunk of request.body) {
    size += chunk.byteLength
    if (size > maxBytes) return null
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}

async function readCreateRoomInput(request: Request, env: Env): Promise<CreateRoomInput | null> {
  const text = await readText(request, MAX_BODY_BYTES)
  if (text === null) return null
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null) return null
  const { rhythm, locale, ownerKey } = body as Record<string, unknown>

  if (!isRhythmId(rhythm) || !isRhythmAllowed(rhythm, env)) return null
  if (typeof locale !== 'string' || !LOCALES.includes(locale as NameLocale)) return null
  if (typeof ownerKey !== 'string') return null
  if (ownerKey.length < MIN_KEY_LENGTH || ownerKey.length > MAX_KEY_LENGTH) return null
  return { rhythm, locale: locale as NameLocale, ownerKey }
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  const input = await readCreateRoomInput(request, env)
  if (!input) return fail(400, 'invalid')

  // Sem cadastro, o IP é o único jeito de reconhecer quem está criando salas em série.
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  const { success } = await env.CREATE_LIMITER.limit({ key: ip })
  if (!success) return fail(429, 'rate_limited')

  for (const { slug, name } of roomCandidates(input.locale)) {
    const created = await env.ROOMS.getByName(slug).create({
      slug,
      name,
      rhythm: input.rhythm,
      ownerKey: input.ownerKey,
    })
    if (created) return json({ slug, name }, 201)
  }
  return fail(503, 'unavailable')
}

async function route(request: Request, env: Env, path: string): Promise<Response> {
  const { method } = request

  if (path === '/api/health' && method === 'GET') return json({ ok: true })
  if (path === '/api/rooms' && method === 'POST') return createRoom(request, env)

  const match = method === 'GET' ? ROOM_PATH.exec(path) : null
  // O endereço é conferido antes de virar nome de objeto: só salas possíveis chegam ao Durable Object.
  if (!match || !isValidSlug(match[1])) return fail(404, 'not_found')
  const room = env.ROOMS.getByName(match[1])

  if (match[2]) {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return fail(426, 'upgrade_required')
    }
    return room.fetch(request)
  }

  const preview = await room.preview()
  return preview ? json(preview) : fail(404, 'not_found')
}

export default {
  async fetch(request, env): Promise<Response> {
    const path = new URL(request.url).pathname
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request)
    try {
      return await route(request, env, path)
    } catch (error) {
      // Inclui a cota diária do plano gratuito estourada: a resposta segue no formato do contrato.
      console.error('api error', error)
      return fail(503, 'unavailable')
    }
  },
} satisfies ExportedHandler<Env>
