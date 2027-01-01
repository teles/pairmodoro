import { describe, expect, it, vi } from 'vitest'
import { encryptPayload, generateVapidKeys, parseTarget, sendPush, vapidHeader, type PushTarget } from './webpush.ts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function b64url(data: Uint8Array): string {
  return Buffer.from(data).toString('base64url')
}

function unb64url(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.from(text, 'base64url'))
}

function cat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(parts.reduce((total, part) => total + part.length, 0)))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** Um navegador de mentira: par de chaves ECDH e segredo de 16 bytes, como o Chrome gera. */
async function browser(endpoint = 'https://fcm.googleapis.com/fcm/send/abc123:APA91bE-xyz') {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const target: PushTarget = { endpoint, keys: { p256dh: b64url(publicKey), auth: b64url(auth) } }
  return { target, privateKey: pair.privateKey, publicKey, auth }
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** O lado do navegador da RFC 8291: lê o cabeçalho, deriva as mesmas chaves e decifra. */
async function decrypt(body: Uint8Array, receiver: { privateKey: CryptoKey; publicKey: Uint8Array; auth: Uint8Array }) {
  const salt = cat(body.subarray(0, 16))
  const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16)
  const idLength = body[20]
  const asPublic = cat(body.subarray(21, 21 + idLength))
  const cipher = cat(body.subarray(21 + idLength))
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, receiver.privateKey, 256))
  const ikm = await hkdf(cat(receiver.auth), secret, cat(encoder.encode('WebPush: info\0'), receiver.publicKey, asPublic), 32)
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12)
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
  const record = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher))
  return { recordSize, idLength, delimiter: record.at(-1), text: decoder.decode(record.subarray(0, -1)) }
}

describe('inscrição do navegador', () => {
  it('aceita a do Chrome e a da Apple, e devolve só os campos usados', async () => {
    const { target } = await browser()
    const parsed = parseTarget({ ...target, expirationTime: null, extra: 'x', keys: { ...target.keys, other: 1 } })
    expect(parsed).toEqual(target)
    expect(Object.keys(parsed!)).toEqual(['endpoint', 'keys'])
    expect(Object.keys(parsed!.keys)).toEqual(['p256dh', 'auth'])

    const apple = { ...target, endpoint: 'https://web.push.apple.com/QGuQyavXutnMH-1' }
    expect(parseTarget(apple)).toEqual(apple)
    const windows = { ...target, endpoint: 'https://wns2-bl2p.notify.windows.com/w/?token=abc' }
    expect(parseTarget(windows)).toEqual(windows)
  })

  it('aceita chave com o "=" do base64 no fim', async () => {
    const { target } = await browser()
    expect(parseTarget({ ...target, keys: { p256dh: `${target.keys.p256dh}=`, auth: `${target.keys.auth}==` } })).not.toBeNull()
  })

  it('recusa endereço fora dos serviços de push', async () => {
    const { target } = await browser()
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://evil.example/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.example/fcm/send/abc',
      'https://notfcm.googleapis.com/fcm/send/abc',
      'https://user@fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      `https://fcm.googleapis.com/${'a'.repeat(1024)}`,
      'nada',
    ]) {
      expect(parseTarget({ ...target, endpoint }), endpoint).toBeNull()
    }
  })

  it('recusa chave do tamanho errado ou formato estranho', async () => {
    const { target, publicKey } = await browser()
    const compressed = cat(Uint8Array.of(0x02), publicKey.subarray(1, 33))
    expect(parseTarget({ ...target, keys: { ...target.keys, p256dh: b64url(compressed) } })).toBeNull()
    expect(parseTarget({ ...target, keys: { ...target.keys, p256dh: b64url(cat(Uint8Array.of(0x03), publicKey.subarray(1))) } })).toBeNull()
    expect(parseTarget({ ...target, keys: { ...target.keys, auth: b64url(new Uint8Array(15)) } })).toBeNull()
    expect(parseTarget({ ...target, keys: { ...target.keys, auth: 'não é base64!' } })).toBeNull()
    expect(parseTarget({ ...target, keys: { p256dh: target.keys.p256dh } })).toBeNull()
    expect(parseTarget({ endpoint: target.endpoint })).toBeNull()
    expect(parseTarget(null)).toBeNull()
    expect(parseTarget('texto')).toBeNull()
  })
})

describe('cifra da mensagem', () => {
  it('o navegador decifra o que o Worker cifrou', async () => {
    const receiver = await browser()
    const message = JSON.stringify({ title: 'Pausa! ☕', body: 'Foco 1 de 4 terminou.' })
    const body = await encryptPayload(encoder.encode(message), receiver.target)
    const result = await decrypt(body, receiver)
    expect(result).toEqual({ recordSize: 4096, idLength: 65, delimiter: 0x02, text: message })
  })

  it('cada envio usa sal e chave novos', async () => {
    const receiver = await browser()
    const first = await encryptPayload(encoder.encode('oi'), receiver.target)
    const second = await encryptPayload(encoder.encode('oi'), receiver.target)
    expect(b64url(first.subarray(0, 16))).not.toBe(b64url(second.subarray(0, 16)))
    expect(b64url(first.subarray(21, 86))).not.toBe(b64url(second.subarray(21, 86)))
  })

  it('bate com o exemplo da RFC 8291 (apêndice A)', async () => {
    const asPublic = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
    const asPrivate = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'
    const point = unb64url(asPublic)
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      { kty: 'EC', crv: 'P-256', d: asPrivate, x: b64url(point.subarray(1, 33)), y: b64url(point.subarray(33)) },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits'],
    )
    const publicKey = await crypto.subtle.importKey('raw', point, { name: 'ECDH', namedCurve: 'P-256' }, true, [])
    const target: PushTarget = {
      endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV',
      keys: {
        p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
    }
    const body = await encryptPayload(encoder.encode('When I grow up, I want to be a watermelon'), target, {
      salt: unb64url('DGv6ra1nlYgDCS1FRnbzlw'),
      serverKeys: { privateKey, publicKey },
    })
    expect(b64url(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })
})

describe('assinatura VAPID', () => {
  it('o JWT confere com a chave pública e aponta para a origem do serviço de push', async () => {
    const vapid = await generateVapidKeys()
    const now = Date.UTC(2026, 11, 19, 15, 0, 0)
    const header = await vapidHeader('https://fcm.googleapis.com/fcm/send/abc:def', vapid, 'https://pairmodoro.com', now)
    const match = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header)
    expect(match).not.toBeNull()
    const [, head, claims, signature, k] = match!
    expect(k).toBe(vapid.publicKey)
    expect(JSON.parse(decoder.decode(unb64url(head)))).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(JSON.parse(decoder.decode(unb64url(claims)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now / 1000 + 12 * 60 * 60,
      sub: 'https://pairmodoro.com',
    })
    const key = await crypto.subtle.importKey('raw', unb64url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      unb64url(signature),
      encoder.encode(`${head}.${claims}`),
    )
    expect(valid).toBe(true)
  })

  it('gera chaves no formato certo', async () => {
    const vapid = await generateVapidKeys()
    expect(unb64url(vapid.publicKey)).toHaveLength(65)
    expect(unb64url(vapid.publicKey)[0]).toBe(0x04)
    expect(unb64url(vapid.privateKey)).toHaveLength(32)
  })
})

describe('envio', () => {
  async function setup(status: number | Error) {
    const receiver = await browser()
    const vapid = await generateVapidKeys()
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input
      void init
      if (status instanceof Error) throw status
      return new Response(null, { status })
    })
    const send = (payload: unknown, options: Parameters<typeof sendPush>[3] = {}) =>
      sendPush(receiver.target, payload, vapid, { fetcher: fetcher as unknown as typeof fetch, ...options })
    return { receiver, vapid, fetcher, send }
  }

  it('manda POST cifrado com os cabeçalhos do Web Push, e o navegador lê a mensagem', async () => {
    const { receiver, vapid, fetcher, send } = await setup(201)
    const payload = { title: 'Pausa!', url: 'https://pairmodoro.com/r/lontra-calma-k7m2xq' }
    expect(await send(payload, { topic: 'fase', ttl: 120 })).toBe('sent')
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe(receiver.target.endpoint)
    expect(init?.method).toBe('POST')
    const headers = init?.headers as Record<string, string>
    expect(headers['Content-Encoding']).toBe('aes128gcm')
    expect(headers['Content-Type']).toBe('application/octet-stream')
    expect(headers.TTL).toBe('120')
    expect(headers.Urgency).toBe('high')
    expect(headers.Topic).toBe('fase')
    expect(headers.Authorization).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${vapid.publicKey}$`))
    const claims = JSON.parse(decoder.decode(unb64url(headers.Authorization.split(' ')[1].slice(2).split('.')[1])))
    expect(claims.sub).toBe('https://pairmodoro.com')
    expect(init?.body).toBeInstanceOf(Uint8Array)
    const { text } = await decrypt(init?.body as Uint8Array, receiver)
    expect(JSON.parse(text)).toEqual(payload)
  })

  it('usa TTL de uma hora e não manda Topic quando não pedido', async () => {
    const { fetcher, send } = await setup(202)
    expect(await send('oi')).toBe('sent')
    const headers = fetcher.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers.TTL).toBe('3600')
    expect(headers.Topic).toBeUndefined()
  })

  it('inscrição que morreu volta como gone', async () => {
    expect(await (await setup(410)).send('oi')).toBe('gone')
    expect(await (await setup(404)).send('oi')).toBe('gone')
  })

  it('erro passageiro do serviço ou da rede volta como failed, sem lançar', async () => {
    expect(await (await setup(500)).send('oi')).toBe('failed')
    expect(await (await setup(503)).send('oi')).toBe('failed')
    expect(await (await setup(429)).send('oi')).toBe('failed')
    expect(await (await setup(new Error('rede'))).send('oi')).toBe('failed')
  })

  it('recusa do serviço volta como rejected: repetir o mesmo envio não adianta', async () => {
    for (const status of [400, 401, 403, 413]) {
      expect(await (await setup(status)).send('oi')).toBe('rejected')
    }
  })

  it('mensagem grande demais nem sai', async () => {
    const { fetcher, send } = await setup(201)
    expect(await send({ text: 'x'.repeat(3000) })).toBe('failed')
    expect(fetcher).not.toHaveBeenCalled()
  })
})
