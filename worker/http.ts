/** Respostas JSON da API, no formato de `openapi/pairmodoro.yaml`. */

export type ApiError = 'invalid' | 'not_found' | 'rate_limited' | 'unavailable' | 'upgrade_required'

export function json(body: unknown, status = 200): Response {
  // A prévia da sala muda a cada segundo: nenhuma resposta da API pode ficar em cache.
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

export function fail(status: number, error: ApiError): Response {
  return json({ error }, status)
}
