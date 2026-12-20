/**
 * Rotas dos avisos com a página fechada. Todas devolvem 404 enquanto as chaves VAPID não
 * existem, e o site esconde os controles: é o mesmo liga e desliga do Slack.
 *
 * - `GET  /api/push/key`: a chave pública, para o navegador se inscrever.
 * - `POST|DELETE /api/rooms/:slug/push`: pedir ou cancelar aviso de fase nesta sala.
 * - `POST /api/reminders`, `PUT|DELETE /api/reminders/:id`, `POST /api/reminders/:id/done`:
 *   o lembrete diário de um hábito.
 */
import { isValidSlug } from '../../shared/names.ts'
import { clientKey, isFromAnotherSite } from '../guard.ts'
import { audit, fail, json, readText } from '../http.ts'
import { vapidKeys } from './keys.ts'
import { isDay, parseReminderInput } from './reminder-input.ts'
import type { PushReply, PushRequest } from './room.ts'

const MAX_BODY_BYTES = 2048
const ROOM_PUSH = /^\/api\/rooms\/([^/]+)\/push$/
const REMINDER = /^\/api\/reminders\/([0-9a-f]{32})(\/done)?$/

async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get('content-type')?.toLowerCase() ?? ''
  if (!type.startsWith('application/json')) return undefined
  const text = await readText(request, MAX_BODY_BYTES)
  if (text === null) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function newReminderId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function limited(route: string): Response {
  audit('rate_limited', { route })
  return fail(429, 'rate_limited', { 'retry-after': '60' })
}

/** Responde se o caminho é de push; `null` deixa o pedido seguir para as outras rotas. */
export async function pushRoute(request: Request, env: Env, path: string): Promise<Response | null> {
  const { method } = request
  const room = ROOM_PUSH.exec(path)
  const reminder = REMINDER.exec(path)
  const isReminders = path === '/api/reminders'
  if (path !== '/api/push/key' && !room && !reminder && !isReminders) return null

  const vapid = vapidKeys(env)
  if (!vapid) return fail(404, 'not_found')
  if (path === '/api/push/key') return method === 'GET' ? json({ publicKey: vapid.publicKey }) : fail(404, 'not_found')

  if (isFromAnotherSite(request)) {
    audit('cross_site', { route: 'push' })
    return fail(403, 'forbidden')
  }
  const limiter = method === 'POST' && isReminders ? env.CREATE_LIMITER : env.LOOKUP_LIMITER
  const { success } = await limiter.limit({ key: clientKey(request) })
  if (!success) return limited('push')

  if (room) {
    if (!isValidSlug(room[1]) || (method !== 'POST' && method !== 'DELETE')) return fail(404, 'not_found')
    const body = (await readJson(request)) as Record<string, unknown> | undefined
    if (!body || typeof body !== 'object') return fail(400, 'invalid')
    const input: PushRequest =
      method === 'POST'
        ? { action: 'subscribe', key: body.key as string, memberId: body.memberId as string, target: body.target, locale: body.locale }
        : { action: 'unsubscribe', key: body.key as string }
    const reply = (await env.ROOMS.getByName(room[1]).integration('push', input)) as PushReply
    if (reply.ok) return new Response(null, { status: 204 })
    return fail(reply.error === 'not_found' ? 404 : reply.error === 'forbidden' ? 403 : 400, reply.error)
  }

  if (isReminders) {
    if (method !== 'POST') return fail(404, 'not_found')
    const input = parseReminderInput(await readJson(request))
    if (!input) return fail(400, 'invalid')
    const id = newReminderId()
    await env.REMINDERS.getByName(id).save(input, 'create')
    return json({ id }, 201)
  }

  const stub = env.REMINDERS.getByName(reminder![1])
  if (reminder![2]) {
    if (method !== 'POST') return fail(404, 'not_found')
    const body = (await readJson(request)) as { day?: unknown } | undefined
    if (!isDay(body?.day)) return fail(400, 'invalid')
    return (await stub.done(body.day)) ? new Response(null, { status: 204 }) : fail(404, 'not_found')
  }
  if (method === 'DELETE') {
    await stub.remove()
    return new Response(null, { status: 204 })
  }
  if (method !== 'PUT') return fail(404, 'not_found')
  const input = parseReminderInput(await readJson(request))
  if (!input) return fail(400, 'invalid')
  return (await stub.save(input, 'update')) ? new Response(null, { status: 204 }) : fail(404, 'not_found')
}
