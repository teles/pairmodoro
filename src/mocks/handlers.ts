import { http, HttpResponse, ws } from 'msw'
import { isValidSlug } from '@shared/names'
import { isValidKey, MAX_GOAL_LENGTH, MAX_ROOM_NAME_LENGTH, ORIGINS } from '@shared/protocol'
import type { components } from '../api/schema'
import { MockRoomHost, parseRhythm } from './host'

type Schemas = components['schemas']

const LOCALES = ['pt-BR', 'en', 'es']

function error(code: Schemas['Error']['error'], status: number) {
  return HttpResponse.json({ error: code } satisfies Schemas['Error'], { status })
}

/** Os mesmos caminhos do `openapi/pairmodoro.yaml`, respondidos pela sala simulada. */
export function createHandlers(host: MockRoomHost) {
  const room = ws.link('*/api/rooms/:slug/ws')

  return [
    http.get('*/api/health', () => HttpResponse.json({ ok: true } satisfies Schemas['Health'])),

    http.post('*/api/rooms', async ({ request }) => {
      const body = (await request.json().catch(() => null)) as Partial<
        Schemas['CreateRoomRequest']
      > | null
      const rhythm = parseRhythm(body?.rhythm)
      const valid =
        body &&
        rhythm &&
        typeof body.locale === 'string' &&
        LOCALES.includes(body.locale) &&
        isValidKey(body.ownerKey) &&
        (body.goal === undefined || (typeof body.goal === 'string' && body.goal.length <= MAX_GOAL_LENGTH)) &&
        (body.name === undefined || (typeof body.name === 'string' && body.name.length <= MAX_ROOM_NAME_LENGTH)) &&
        (body.source === undefined || body.source === 'habit' || body.source === 'new') &&
        (body.origin === undefined || (ORIGINS as readonly unknown[]).includes(body.origin))
      if (!valid) return error('invalid', 400)

      const created = host.create({
        rhythm,
        locale: body.locale as Schemas['Locale'],
        ownerKey: body.ownerKey as string,
        goal: body.goal,
        name: body.name,
        habit: body.source === 'habit',
      })
      if (!created) return error('unavailable', 503)
      return HttpResponse.json(created satisfies Schemas['CreatedRoom'], { status: 201 })
    }),

    // Avisos com a página fechada precisam do Worker de verdade: na demonstração, ficam desligados.
    http.get('*/api/push/key', () => error('not_found', 404)),

    http.get('*/api/rooms/:slug', ({ params }) => {
      const slug = String(params.slug)
      const preview = isValidSlug(slug) ? host.preview(slug) : null
      if (!preview) return error('not_found', 404)
      return HttpResponse.json(preview satisfies Schemas['RoomPreview'])
    }),

    room.addEventListener('connection', ({ client, params }) => {
      host.connect(client, String(params.slug))
      client.addEventListener('message', (event) => host.receive(client.id, event.data))
      client.addEventListener('close', () => host.close(client.id))
    }),
  ]
}
