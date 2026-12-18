import { http, HttpResponse, ws } from 'msw'
import { isValidSlug } from '@shared/names'
import type { components } from '../api/schema'
import { MockRoomHost, rhythmAllowed } from './host'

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
      const valid =
        body &&
        rhythmAllowed(body.rhythm) &&
        typeof body.locale === 'string' &&
        LOCALES.includes(body.locale) &&
        typeof body.ownerKey === 'string' &&
        body.ownerKey.length >= 16 &&
        body.ownerKey.length <= 64
      if (!valid) return error('invalid', 400)

      const created = host.create({
        rhythm: body.rhythm as Schemas['RhythmId'],
        locale: body.locale as Schemas['Locale'],
        ownerKey: body.ownerKey as string,
      })
      if (!created) return error('unavailable', 503)
      return HttpResponse.json(created satisfies Schemas['CreatedRoom'], { status: 201 })
    }),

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
