/**
 * Conversa com o Slack: confere a assinatura do que chega e chama a API Web.
 *
 * O segredo de assinatura fica no Worker (`SLACK_SIGNING_SECRET`). Sem ele, as rotas do
 * Slack respondem como se não existissem. O token do bot é por workspace: veja
 * `installations.ts`.
 */
import type { NameLocale } from '../../shared/names.ts'

export interface SlackConfig {
  signingSecret: string
  /** Endereço do site nos links que vão para o Slack. */
  origin: string
}

const DEFAULT_ORIGIN = 'https://pairmodoro.com'
/** O Slack assina com a hora do envio; pedido mais velho que isto pode ser uma repetição. */
const MAX_AGE_SECONDS = 5 * 60
const API = 'https://slack.com/api/'
const CALL_TIMEOUT_MS = 5000

export function slackConfig(env: Env): SlackConfig | null {
  const vars = env as { SLACK_SIGNING_SECRET?: string; PUBLIC_ORIGIN?: string }
  if (!vars.SLACK_SIGNING_SECRET) return null
  let origin = DEFAULT_ORIGIN
  try {
    if (vars.PUBLIC_ORIGIN) {
      const url = new URL(vars.PUBLIC_ORIGIN)
      // HTTP só para o servidor local, em desenvolvimento.
      const local = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
      if (url.protocol === 'https:' || local) origin = url.origin
    }
  } catch {
    // Fica o endereço de produção.
  }
  return { signingSecret: vars.SLACK_SIGNING_SECRET, origin }
}

const encoder = new TextEncoder()

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Compara sem parar no primeiro caractere diferente, para o tempo não entregar a assinatura. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index)
  return diff === 0
}

/**
 * Confere que o pedido saiu do Slack: HMAC-SHA256 do corpo com o segredo de assinatura,
 * como manda a documentação ("v0:timestamp:corpo").
 */
export async function isFromSlack(secret: string, headers: Headers, body: string, now: number): Promise<boolean> {
  const timestamp = headers.get('x-slack-request-timestamp') ?? ''
  const signature = headers.get('x-slack-signature') ?? ''
  if (!/^\d{1,12}$/.test(timestamp) || !signature.startsWith('v0=')) return false
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) return false
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`v0:${timestamp}:${body}`))
  return sameText(`v0=${hex(mac)}`, signature)
}

export interface SlackResult {
  ok: boolean
  error?: string
  [field: string]: unknown
}

export type Fetcher = typeof fetch

/** Chama um método da API Web. Falha de rede vira `{ ok: false }`: quem chama decide o que fazer. */
export async function callSlack(
  token: string,
  method: string,
  body: Record<string, unknown>,
  fetcher: Fetcher = fetch,
): Promise<SlackResult> {
  try {
    const response = await fetcher(`${API}${method}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    })
    if (!response.ok) return { ok: false, error: `http_${response.status}` }
    return (await response.json()) as SlackResult
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.name : 'network' }
  }
}

/** Idioma do Slack de quem pediu, nos três que o Pairmodoro fala. */
export function toNameLocale(slackLocale: unknown): NameLocale {
  if (typeof slackLocale !== 'string') return 'en'
  if (slackLocale.startsWith('pt')) return 'pt-BR'
  if (slackLocale.startsWith('es')) return 'es'
  return 'en'
}

export async function userLocale(token: string, user: string, fetcher: Fetcher = fetch): Promise<NameLocale> {
  try {
    const response = await fetcher(`${API}users.info?user=${encodeURIComponent(user)}&include_locale=true`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    })
    const data = (await response.json()) as { ok?: boolean; user?: { locale?: string } }
    return data.ok ? toNameLocale(data.user?.locale) : 'pt-BR'
  } catch {
    return 'pt-BR'
  }
}

/** Resposta pelo `response_url` de uma interação. Só aceita endereços do próprio Slack. */
export async function respond(url: string, body: Record<string, unknown>, fetcher: Fetcher = fetch): Promise<void> {
  if (!url.startsWith('https://hooks.slack.com/')) return
  try {
    await fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    })
  } catch {
    // A pessoa só não vê a confirmação; o que importa já foi feito.
  }
}
