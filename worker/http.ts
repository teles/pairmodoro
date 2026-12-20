/** Respostas JSON da API, no formato de `openapi/pairmodoro.yaml`. */

const DEFAULT_ORIGIN = 'https://pairmodoro.com'

/**
 * Endereço do site nos links que saem do servidor (Slack, MCP). Produção por padrão;
 * `PUBLIC_ORIGIN` troca por outro endereço HTTPS ou pelo servidor local, em desenvolvimento.
 */
export function publicOrigin(env: Env): string {
  const value = (env as { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN
  if (!value) return DEFAULT_ORIGIN
  try {
    const url = new URL(value)
    // HTTP só para o servidor local, em desenvolvimento.
    const local = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
    return url.protocol === 'https:' || local ? url.origin : DEFAULT_ORIGIN
  } catch {
    return DEFAULT_ORIGIN
  }
}

export type ApiError =
  | 'invalid'
  | 'forbidden'
  | 'unauthorized'
  | 'not_found'
  | 'rate_limited'
  | 'unavailable'
  | 'upgrade_required'

/**
 * Vai em toda resposta da API. O site estático recebe os cabeçalhos dele por
 * `public/_headers`, que não vale para o que o Worker responde.
 */
const API_HEADERS: Record<string, string> = {
  // A prévia da sala muda a cada segundo: nenhuma resposta da API pode ficar em cache.
  'cache-control': 'no-store',
  // A resposta é sempre JSON: o navegador não deve adivinhar outro tipo nem executar nada dela.
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-frame-options': 'DENY',
  // Outro site não consegue embutir nem ler a resposta.
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000',
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...API_HEADERS, ...headers } })
}

export function fail(status: number, error: ApiError, headers: Record<string, string> = {}): Response {
  return json({ error }, status, headers)
}

/** Os mesmos cabeçalhos numa resposta montada por uma biblioteca, como a do MCP. */
export function withApiHeaders(response: Response): Response {
  const copy = new Response(response.body, response)
  for (const [name, value] of Object.entries(API_HEADERS)) copy.headers.set(name, value)
  return copy
}

/**
 * Registro de eventos de segurança, uma linha de JSON por evento. De propósito, não leva
 * o endereço da sala (é ele que dá acesso a ela) nem o IP de quem pediu.
 */
export function audit(event: string, detail: Record<string, string | number> = {}): void {
  console.warn(JSON.stringify({ audit: event, ...detail }))
}

/** Lê o corpo com teto de tamanho: um pedido gigante não chega a ocupar a memória. */
export async function readText(request: Request, maxBytes: number): Promise<string | null> {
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
