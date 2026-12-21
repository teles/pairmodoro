/**
 * Porta HTTP da API (contrato em `openapi/pairmodoro.yaml`). O site em si sai dos
 * assets estáticos: o Worker só é chamado para `/api/*`.
 */
import { isValidSlug, roomCandidates, type NameLocale } from '../shared/names.ts'
import { isValidKey, MAX_GOAL_LENGTH, ORIGINS, type Origin, type RhythmId } from '../shared/protocol.ts'
import { isRhythmAllowed, parseRhythm } from './events.ts'
import { clientKey, isFromAnotherSite } from './guard.ts'
import { audit, fail, json, readText } from './http.ts'
import { mcp } from './mcp.ts'
import { page } from './pages.ts'
import { pushRoute } from './push/routes.ts'
import { slackRoute } from './slack/routes.ts'

export { Reminder } from './push/reminder.ts'
export { Room } from './room.ts'

const LOCALES: readonly NameLocale[] = ['pt-BR', 'en', 'es']
const MAX_BODY_BYTES = 1024
/** Janela dos limitadores em `wrangler.jsonc`, em segundos. */
const LIMIT_WINDOW_SECONDS = 60
const ROOM_PATH = /^\/api\/rooms\/([^/]+)(\/ws)?$/
/** Servidor MCP para assistentes de IA (`mcp.ts`). */
const MCP_PATH = '/mcp'

interface CreateRoomInput {
  rhythm: RhythmId
  locale: NameLocale
  ownerKey: string
  goal?: string
  /** `habit`: o "Começar" de um hábito, na página inicial. `new`: o endereço /new. */
  source?: 'habit' | 'new'
  /** De onde veio a visita, de uma lista fixa (ver `ORIGINS`). */
  origin?: Origin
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
  const { locale, ownerKey, goal, source, origin } = body as Record<string, unknown>
  const rhythm = parseRhythm((body as Record<string, unknown>).rhythm)

  if (!rhythm || !isRhythmAllowed(rhythm, env)) return null
  if (typeof locale !== 'string' || !LOCALES.includes(locale as NameLocale)) return null
  if (!isValidKey(ownerKey)) return null
  if (goal !== undefined && (typeof goal !== 'string' || goal.length > MAX_GOAL_LENGTH)) return null
  if (source !== undefined && source !== 'habit' && source !== 'new') return null
  if (origin !== undefined && !(ORIGINS as readonly unknown[]).includes(origin)) return null
  return { rhythm, locale: locale as NameLocale, ownerKey, goal, source, origin: origin as Origin | undefined }
}

function tooMany(route: string): Response {
  audit('rate_limited', { route })
  return fail(429, 'rate_limited', { 'retry-after': String(LIMIT_WINDOW_SECONDS) })
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  if (isFromAnotherSite(request)) {
    audit('cross_site', { route: 'create' })
    return fail(403, 'forbidden')
  }
  // Um formulário de outro site só consegue mandar texto simples: exigir JSON fecha essa porta também.
  const type = request.headers.get('content-type')?.toLowerCase() ?? ''
  if (!type.startsWith('application/json')) return fail(400, 'invalid')

  const input = await readCreateRoomInput(request, env)
  if (!input) return fail(400, 'invalid')

  const { success } = await env.CREATE_LIMITER.limit({ key: clientKey(request) })
  if (!success) return tooMany('create')

  for (const { slug, name } of roomCandidates(input.locale)) {
    const created = await env.ROOMS.getByName(slug).create({
      slug,
      name,
      rhythm: input.rhythm,
      ownerKey: input.ownerKey,
      goal: input.goal,
      source: input.source ?? 'site',
      origin: input.origin,
    })
    if (created) return json({ slug, name }, 201)
  }
  return fail(503, 'unavailable')
}

async function route(request: Request, env: Env, path: string): Promise<Response> {
  const { method } = request

  if (path === '/api/health' && method === 'GET') return json({ ok: true })
  const slack = await slackRoute(request, env, path)
  if (slack) return slack
  const push = await pushRoute(request, env, path)
  if (push) return push
  if (path === '/api/rooms' && method === 'POST') return createRoom(request, env)

  const match = method === 'GET' ? ROOM_PATH.exec(path) : null
  // O endereço é conferido antes de virar nome de objeto: só salas possíveis chegam ao Durable Object.
  if (!match || !isValidSlug(match[1])) return fail(404, 'not_found')
  const wantsSocket = Boolean(match[2])

  if (wantsSocket) {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return fail(426, 'upgrade_required')
    }
    // Sem isto, qualquer site poderia abrir conexões com uma sala usando o navegador dos visitantes dele.
    if (isFromAnotherSite(request)) {
      audit('cross_site', { route: 'socket' })
      return fail(403, 'forbidden')
    }
  }

  // Cada consulta acorda o objeto da sala, exista ela ou não: o limite segura quem sai testando endereços.
  const { success } = await env.LOOKUP_LIMITER.limit({ key: clientKey(request) })
  if (!success) return tooMany(wantsSocket ? 'socket' : 'preview')

  const room = env.ROOMS.getByName(match[1])
  if (wantsSocket) return room.fetch(request)

  const preview = await room.preview()
  return preview ? json(preview) : fail(404, 'not_found')
}

export default {
  async fetch(request, env): Promise<Response> {
    const path = new URL(request.url).pathname
    const api = path.startsWith('/api/')
    if (!api && path !== MCP_PATH) return page(request, env, path)
    try {
      if (api) return await route(request, env, path)
      // A entrada do MCP é leve: a biblioteca oficial só carrega quando o caminho rápido não serve.
      return await mcp(request, env)
    } catch (error) {
      // Inclui a cota diária do plano gratuito estourada: a resposta segue no formato do contrato.
      // O detalhe do erro vai só para o registro: quem pediu recebe uma resposta genérica.
      console.error('api error', error instanceof Error ? error.message : 'unknown')
      return fail(503, 'unavailable')
    }
  },
} satisfies ExportedHandler<Env>
