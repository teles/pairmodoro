/**
 * Envio de Web Push direto do Worker, só com WebCrypto: sem dependência nova e sem
 * servidor intermediário. A mensagem vai cifrada para o navegador (RFC 8291, aes128gcm)
 * e o pedido vai assinado com a chave VAPID do site (RFC 8292), que é como o serviço
 * de push do navegador (Google, Mozilla, Apple, Microsoft) sabe que somos nós.
 *
 * Quem chama decide o que fazer com o resultado: `gone` quer dizer que a inscrição
 * morreu (a pessoa desligou os avisos ou limpou o navegador) e deve ser apagada.
 */

/** A inscrição de um navegador, como `PushSubscription.toJSON()` entrega. */
export interface PushTarget {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

/**
 * Chaves VAPID em base64url: a pública é o ponto P-256 cru, sem compressão (65 bytes);
 * a privada é o escalar `d` (32 bytes). A privada só vive em segredo do Worker.
 */
export interface VapidKeys {
  publicKey: string
  privateKey: string
}

/**
 * `gone`: o serviço de push respondeu 404 ou 410, a inscrição não existe mais.
 * `rejected`: o serviço recusou o pedido (400, 401, 403, 413...); repetir o mesmo envio não adianta.
 * `failed`: falha passageira (rede, 5xx, 429); vale tentar de novo mais tarde.
 */
export type PushResult = 'sent' | 'gone' | 'rejected' | 'failed'

/**
 * Os serviços de push aceitos. O Worker vai chamar esse endereço sozinho, inclusive todo
 * dia no lembrete dos hábitos: sem esta lista, qualquer um faria o Worker bater em
 * qualquer URL. Vale o nome exato ou um subdomínio dele (`web.push.apple.com`,
 * `wns2-xx.notify.windows.com`).
 */
export const PUSH_HOSTS: readonly string[] = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
]

const MAX_ENDPOINT = 1024
/** Bem abaixo dos 4 KB que os serviços aceitam, já contando cabeçalho e cifra. */
const MAX_PAYLOAD = 3000
/** Tamanho do registro na cifra. A mensagem cabe sempre em um só. */
const RECORD_SIZE = 4096
const JWT_LIFETIME_S = 12 * 60 * 60
const DEFAULT_SUBJECT = 'https://pairmodoro.com'

const encoder = new TextEncoder()

// ---------------------------------------------------------------------------
// base64url

function bytes(length: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(length))
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = bytes(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function toBase64Url(data: Uint8Array): string {
  let binary = ''
  for (const byte of data) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Aceita base64url com ou sem `=` no fim. Qualquer outra coisa: `null`. */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(text)) return null
  const plain = text.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/')
  if (plain.length % 4 === 1) return null
  try {
    const binary = atob(plain + '='.repeat((4 - (plain.length % 4)) % 4))
    const out = bytes(binary.length)
    for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index)
    return out
  } catch {
    return null
  }
}

function isPushHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return PUSH_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))
}

/**
 * Confere uma inscrição vinda do navegador e devolve uma cópia limpa, só com os campos
 * que usamos. Endereço fora dos serviços de push conhecidos ou chave do tamanho errado:
 * `null`.
 */
export function parseTarget(input: unknown): PushTarget | null {
  if (typeof input !== 'object' || input === null) return null
  const { endpoint, keys } = input as { endpoint?: unknown; keys?: unknown }
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT) return null
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !isPushHost(url.hostname)) return null

  if (typeof keys !== 'object' || keys === null) return null
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown }
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null
  const publicKey = fromBase64Url(p256dh)
  const secret = fromBase64Url(auth)
  if (!publicKey || publicKey.length !== 65 || publicKey[0] !== 0x04) return null
  if (!secret || secret.length !== 16) return null
  return { endpoint, keys: { p256dh, auth } }
}

// ---------------------------------------------------------------------------
// Cifra da mensagem (RFC 8291)

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8)
  return new Uint8Array(bits)
}

/**
 * O corpo cifrado do push: cabeçalho (sal, tamanho do registro, chave pública
 * descartável do servidor) e a mensagem cifrada com o delimitador de último registro.
 * `salt` e `serverKeys` só existem para os testes reproduzirem um resultado conhecido.
 */
export async function encryptPayload(
  plaintext: Uint8Array,
  target: PushTarget,
  opts: { salt?: Uint8Array; serverKeys?: CryptoKeyPair } = {},
): Promise<Uint8Array> {
  const uaPublic = fromBase64Url(target.keys.p256dh)
  const authSecret = fromBase64Url(target.keys.auth)
  if (!uaPublic || !authSecret) throw new Error('inscrição inválida')

  const salt = opts.salt ? concat(opts.salt) : crypto.getRandomValues(bytes(16))
  const serverKeys =
    opts.serverKeys ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair)
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', serverKeys.publicKey)) as ArrayBuffer)

  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  // Os tipos do Worker chamam o campo de `$public`; o runtime, como o padrão, lê `public`.
  const ecdh = { name: 'ECDH', public: uaKey } as unknown as SubtleCryptoDeriveKeyAlgorithm
  const secret = new Uint8Array(await crypto.subtle.deriveBits(ecdh, serverKeys.privateKey, 256))

  const ikm = await hkdf(authSecret, secret, concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const cek = await hkdf(salt, ikm, concat(encoder.encode('Content-Encoding: aes128gcm\0')), 16)
  const nonce = await hkdf(salt, ikm, concat(encoder.encode('Content-Encoding: nonce\0')), 12)

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  // 0x02: delimitador do último (e único) registro.
  const record = concat(plaintext, Uint8Array.of(0x02))
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, record))

  const header = bytes(16 + 4 + 1)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = asPublic.length
  return concat(header, asPublic, cipher)
}

// ---------------------------------------------------------------------------
// Assinatura VAPID (RFC 8292)

const signingKeys = new Map<string, Promise<CryptoKey>>()

/** A chave privada importada uma vez por instância: a mesma serve para todos os pushes. */
function signingKey(vapid: VapidKeys): Promise<CryptoKey> {
  let key = signingKeys.get(vapid.privateKey)
  if (!key) {
    const publicKey = fromBase64Url(vapid.publicKey)
    if (!publicKey || publicKey.length !== 65) return Promise.reject(new Error('chave VAPID pública inválida'))
    key = crypto.subtle.importKey(
      'jwk',
      {
        kty: 'EC',
        crv: 'P-256',
        d: vapid.privateKey.replace(/=+$/, ''),
        x: toBase64Url(publicKey.subarray(1, 33)),
        y: toBase64Url(publicKey.subarray(33, 65)),
      },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    )
    key.catch(() => signingKeys.delete(vapid.privateKey))
    signingKeys.set(vapid.privateKey, key)
  }
  return key
}

/**
 * O cabeçalho `Authorization` do push: um JWT ES256 para a origem do serviço de push,
 * válido por 12 horas, e a chave pública que o confere. O WebCrypto já assina no
 * formato do JWT (r e s colados, 64 bytes), sem conversão de DER.
 */
export async function vapidHeader(endpoint: string, vapid: VapidKeys, subject: string, now: number): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = toBase64Url(
    encoder.encode(
      JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + JWT_LIFETIME_S, sub: subject }),
    ),
  )
  const unsigned = `${header}.${claims}`
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    await signingKey(vapid),
    encoder.encode(unsigned),
  )
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${vapid.publicKey.replace(/=+$/, '')}`
}

// ---------------------------------------------------------------------------
// Envio

/**
 * Manda um push. Nunca lança: erro de rede, tropeço do serviço (5xx, 429) ou mensagem grande
 * demais viram `failed`; recusa do serviço (os outros 4xx) vira `rejected`; inscrição que não
 * existe mais vira `gone`.
 */
export async function sendPush(
  target: PushTarget,
  payload: unknown,
  vapid: VapidKeys,
  options: {
    ttl?: number
    urgency?: 'normal' | 'high'
    topic?: string
    subject?: string
    now?: number
    fetcher?: typeof fetch
  } = {},
): Promise<PushResult> {
  try {
    const text = encoder.encode(JSON.stringify(payload))
    if (text.length > MAX_PAYLOAD) return 'failed'
    const body = await encryptPayload(text, target)
    const headers: Record<string, string> = {
      Authorization: await vapidHeader(target.endpoint, vapid, options.subject ?? DEFAULT_SUBJECT, options.now ?? Date.now()),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(options.ttl ?? 3600),
      Urgency: options.urgency ?? 'high',
    }
    if (options.topic) headers.Topic = options.topic
    const response = await (options.fetcher ?? fetch)(target.endpoint, { method: 'POST', headers, body })
    if (response.status === 200 || response.status === 201 || response.status === 202) return 'sent'
    if (response.status === 404 || response.status === 410) return 'gone'
    if (response.status >= 400 && response.status < 500 && response.status !== 429) return 'rejected'
    return 'failed'
  } catch {
    return 'failed'
  }
}

/** Um par de chaves VAPID novo, no formato de `VapidKeys`. */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const publicKey = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey
  if (!jwk.d) throw new Error('chave privada sem d')
  return { publicKey: toBase64Url(publicKey), privateKey: jwk.d }
}
