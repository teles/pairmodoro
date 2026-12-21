#!/usr/bin/env node
/**
 * Teste de fumaça da API de verdade (Worker + Durable Object), de ponta a ponta.
 *
 *   node scripts/smoke-api.mjs [url-base] [--full] [--burst]
 *
 * Sem argumentos usa http://127.0.0.1:8787 (`wrangler dev`). Leva perto de um minuto,
 * porque espera o alarme virar o foco de 40 s do ritmo "demo" em pausa.
 *   --full   espera também o resto da sessão (pausa, segundo foco, pausa final e fim): mais ~3 minutos.
 *   --burst  cria salas e consulta endereços em rajada até os limites por IP responderem 429.
 *            Deixa salas vazias para trás (somem em 24 h) e trava criação e consultas por um
 *            minuto: espere esse tempo antes de rodar de novo.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'

const args = process.argv.slice(2)
const flags = new Set(args.filter((arg) => arg.startsWith('--')))
const base = (args.find((arg) => !arg.startsWith('--')) ?? 'http://127.0.0.1:8787').replace(/\/+$/, '')
const wsBase = base.replace(/^http/, 'ws')

const CLOSE_REJECTED = 4001
const CLOSE_KICKED = 4002
const CLOSE_LEFT = 4003
const CLOSE_POLICY_VIOLATION = 1008
const CAPACITY = 8
const CODE_ALPHABET = 'bcdfghjkmnpqrstvwxz23456789'
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*-[bcdfghjkmnpqrstvwxz2-9]{6}$/
const OTHER_SITE = 'https://outro-site.example'

/** Código no formato dos endereços de sala, para pedir salas que não existem. */
function fakeCode() {
  return Array.from(randomBytes(6), (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')
}

let passed = 0
let failed = 0

function check(name, ok, detail = '') {
  if (ok) passed += 1
  else failed += 1
  console.log(`  ${ok ? 'ok    ' : 'FALHOU'}  ${name}${ok || !detail ? '' : `\n          ${detail}`}`)
  return ok
}

function section(title) {
  console.log(`\n${title}`)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const show = (value) => JSON.stringify(value)

async function api(method, path, body, headers = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const text = await response.text()
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    // Corpo que não é JSON (o site estático, por exemplo): fica só o texto.
  }
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    headers: response.headers,
    data,
    text,
  }
}

/** Faz o pedido de upgrade à mão para enxergar o status HTTP, que o WebSocket do Node esconde. */
function upgradeStatus(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(base + path)
    const request = (url.protocol === 'https:' ? https : http).request(url, {
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        ...headers,
      },
    })
    request.on('response', (response) => {
      response.resume()
      resolve(response.statusCode)
    })
    request.on('upgrade', (response, socket) => {
      socket.destroy()
      resolve(response.statusCode)
    })
    request.on('error', reject)
    request.end()
  })
}

const clients = []

class Client {
  constructor(label, slug, key = `smoke-${randomUUID()}`) {
    this.label = label
    this.key = key
    this.id = null
    this.inbox = []
    this.cursor = 0
    this.closed = null
    this.wake = () => {}
    this.ws = new WebSocket(`${wsBase}/api/rooms/${slug}/ws`)
    this.ws.addEventListener('message', (event) => {
      let message = event.data
      try {
        message = JSON.parse(event.data)
      } catch {
        // "pong" chega como texto puro.
      }
      this.inbox.push(message)
      this.wake()
    })
    this.ws.addEventListener('close', (event) => {
      this.closed = { code: event.code, reason: event.reason }
      this.wake()
    })
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', () => reject(new Error(`${label}: a conexão não abriu`)), {
        once: true,
      })
    })
    clients.push(this)
  }

  send(event) {
    this.ws.send(typeof event === 'string' || event instanceof Uint8Array ? event : JSON.stringify(event))
  }

  /** Próxima mensagem, a partir da última lida, que passa em `match`. As anteriores são descartadas. */
  async next(what, match, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      while (this.cursor < this.inbox.length) {
        const message = this.inbox[this.cursor]
        this.cursor += 1
        if (match(message)) return message
      }
      const left = deadline - Date.now()
      if (left <= 0 || this.closed) {
        const why = this.closed ? `conexão fechada com ${this.closed.code}` : `${timeoutMs} ms sem resposta`
        throw new Error(`${this.label}: esperava ${what} (${why})`)
      }
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, left)
        this.wake = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    }
  }

  state(what, match = () => true, timeoutMs) {
    return this.next(what, (message) => message?.type === 'state' && match(message.state, message), timeoutMs)
  }

  error(code) {
    return this.next(`erro ${code}`, (message) => message?.type === 'error' && message.code === code)
  }

  async hello(name, color = 'blue') {
    await this.opened
    this.send({ type: 'hello', key: this.key, name, color })
    const message = await this.state(`o estado depois do hello de ${name}`)
    this.id = message.you
    return message
  }

  async untilClosed(timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs
    while (!this.closed && Date.now() < deadline) await sleep(20)
    if (!this.closed) throw new Error(`${this.label}: esperava a conexão fechar`)
    return this.closed
  }

  close() {
    if (this.ws.readyState <= WebSocket.OPEN) this.ws.close(1000)
  }
}

/** Cria a sala; se o limite por IP estiver ativo (rodada anterior com --burst), espera a janela passar. */
async function createRoom(rhythm, ownerKey, extra = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const created = await api('POST', '/api/rooms', { rhythm, locale: 'pt-BR', ownerKey, ...extra })
    if (created.status !== 429 || attempt >= 7) return created
    console.log('          (limite de criação ativo: esperando 10 s)')
    await sleep(10_000)
  }
}

async function main() {
  console.log(`Pairmodoro · teste de fumaça em ${base}`)
  const ownerKey = `smoke-owner-${randomUUID()}`

  section('HTTP')
  const health = await api('GET', '/api/health')
  check('GET /api/health responde 200 { ok: true }', health.status === 200 && health.data?.ok === true, health.text)

  const invalidBodies = {
    'ritmo desconhecido': { rhythm: 'constructor', locale: 'pt-BR', ownerKey },
    'idioma desconhecido': { rhythm: 'long', locale: 'fr', ownerKey },
    'ownerKey curta': { rhythm: 'long', locale: 'pt-BR', ownerKey: 'curta' },
    'ownerKey com caractere fora do padrão': { rhythm: 'long', locale: 'pt-BR', ownerKey: `${ownerKey} <x>` },
    'corpo que não é JSON': 'rhythm=25-5',
    'corpo grande demais': { rhythm: 'long', locale: 'pt-BR', ownerKey, extra: 'x'.repeat(2000) },
    'meta longa demais': { rhythm: 'long', locale: 'pt-BR', ownerKey, goal: 'x'.repeat(81) },
    'origem desconhecida': { rhythm: 'long', locale: 'pt-BR', ownerKey, source: 'slack' },
    'site de origem fora da lista': { rhythm: 'long', locale: 'pt-BR', ownerKey, origin: 'https://exemplo.com' },
  }
  for (const [name, body] of Object.entries(invalidBodies)) {
    const refused = await api('POST', '/api/rooms', body)
    check(
      `POST /api/rooms com ${name} responde 400 invalid`,
      refused.status === 400 && refused.data?.error === 'invalid',
      `${refused.status} ${refused.text}`,
    )
  }

  const plain = await api('POST', '/api/rooms', JSON.stringify({ rhythm: 'long', locale: 'pt-BR', ownerKey }), {
    'content-type': 'text/plain',
  })
  check(
    'POST /api/rooms sem content-type JSON responde 400 invalid',
    plain.status === 400 && plain.data?.error === 'invalid',
    `${plain.status} ${plain.text}`,
  )
  const foreignPost = await api('POST', '/api/rooms', { rhythm: 'long', locale: 'pt-BR', ownerKey }, { origin: OTHER_SITE })
  check(
    'POST /api/rooms com Origin de outro site responde 403 forbidden',
    foreignPost.status === 403 && foreignPost.data?.error === 'forbidden',
    `${foreignPost.status} ${foreignPost.text}`,
  )
  const ownPost = await api('POST', '/api/rooms', { rhythm: 'nao-existe', locale: 'pt-BR', ownerKey }, { origin: base })
  check(
    'POST /api/rooms com Origin do próprio site passa da conferência de origem',
    ownPost.status === 400 && ownPost.data?.error === 'invalid',
    `${ownPost.status} ${ownPost.text}`,
  )

  let demo = true
  let created = await createRoom('demo', ownerKey)
  if (created.status === 400) {
    // Produção: ALLOW_DEMO_RHYTHM não é "true". O roteiro segue com 25-5 e troca de fase com `skip`.
    demo = false
    console.log('  aviso   ritmo "demo" recusado por este servidor: a virada de fase pelo alarme NÃO será testada')
    created = await createRoom('long', ownerKey)
  }
  const slug = created.data?.slug
  check(
    `POST /api/rooms cria a sala ${demo ? 'demo' : 'long'} com 201 { slug, name }`,
created.status === 201 && SLUG.test(slug ?? '') && typeof created.data?.name === 'string',
    `${created.status} ${created.text}`,
  )
  if (created.status !== 201) throw new Error('sem sala não dá para continuar')

  // Quem chega pelo Product Hunt (ou outro site da lista) cria a sala com a origem junto.
  const withOrigin = await createRoom('long', `smoke-origin-${randomUUID()}`, { origin: 'producthunt' })
  check('POST /api/rooms aceita a origem da visita (origin: producthunt)', withOrigin.status === 201, `${withOrigin.status} ${withOrigin.text}`)
  console.log(`          sala: ${created.data.name} (/r/${slug})`)
  check('a resposta da criação não devolve a ownerKey', !created.text.includes(ownerKey))
  check(
    'toda resposta da API leva os cabeçalhos de segurança',
    [health, created, plain, foreignPost].every(
      (response) =>
        response.headers.get('cache-control') === 'no-store' &&
        response.headers.get('x-content-type-options') === 'nosniff' &&
        response.headers.get('x-frame-options') === 'DENY' &&
        response.headers.get('referrer-policy') === 'no-referrer' &&
        (response.headers.get('content-security-policy') ?? '').includes("default-src 'none'") &&
        (response.headers.get('strict-transport-security') ?? '').includes('max-age='),
    ),
  )

  const focusMs = demo ? 40_000 : 25 * 60_000
  const breakMs = demo ? 45_000 : 5 * 60_000
  const finalBreakMs = demo ? 60_000 : 15 * 60_000
  const cycles = demo ? 2 : 4

  const empty = await api('GET', `/api/rooms/${slug}`)
  const p = empty.data ?? {}
  check(
    'prévia antes de alguém entrar: lobby, vazia, com os dados do ritmo',
    empty.status === 200 &&
      p.slug === slug &&
      p.name === created.data.name &&
      p.rhythm === (demo ? 'demo' : 'long') &&
      p.phase === 'lobby' &&
      p.cycle === 1 &&
      p.cycles === cycles &&
      p.phaseEndsAt === null &&
      p.paused === false &&
      p.pausedBy === null &&
      typeof p.now === 'number' &&
      p.goal === '' &&
      Array.isArray(p.members) &&
      p.members.length === 0 &&
      p.capacity === CAPACITY &&
      p.full === false &&
      typeof p.remainingMs === 'number' &&
      p.remainingMs > 0 &&
      p.harvest === 0 &&
      p.lastHarvest === null &&
      p.startsOnJoin === false,
    `${empty.status} ${empty.text}`,
  )
  check('a prévia não tem campos fora do contrato', Object.keys(p).length === 18 && !empty.text.includes(ownerKey))

  const ghost = `fumaca-de-teste-${fakeCode()}`
  const miss = await api('GET', `/api/rooms/${ghost}`)
  check(
    'prévia de sala desconhecida responde 404 not_found',
    miss.status === 404 && miss.data?.error === 'not_found',
    `${miss.status} ${miss.text}`,
  )
  const ghostUpgrade = await upgradeStatus(`/api/rooms/${ghost}/ws`)
  check('WebSocket de sala desconhecida responde 404', ghostUpgrade === 404, `status ${ghostUpgrade}`)
  const missAgain = await api('GET', `/api/rooms/${ghost}`)
  check(
    'a sala desconhecida continua 404 depois das consultas (nada foi criado)',
    missAgain.status === 404 && missAgain.data?.error === 'not_found',
    `${missAgain.status} ${missAgain.text}`,
  )

  const badSlug = await api('GET', '/api/rooms/Nome_Inválido')
  check('endereço fora do padrão responde 404 not_found', badSlug.status === 404 && badSlug.data?.error === 'not_found')
  const noCode = await api('GET', `/api/rooms/${slug.slice(0, -7)}`)
  check(
    'o endereço da sala sem o código do fim responde 404 not_found',
    noCode.status === 404 && noCode.data?.error === 'not_found',
    `${noCode.status} ${noCode.text}`,
  )
  const other = await api('GET', '/api/nada-aqui')
  check('outro caminho em /api responde 404 em JSON', other.status === 404 && other.data?.error === 'not_found')
  const wrongMethod = await api('DELETE', `/api/rooms/${slug}`)
  check('método não previsto responde 404 em JSON', wrongMethod.status === 404 && wrongMethod.data?.error === 'not_found')
  const noUpgrade = await api('GET', `/api/rooms/${slug}/ws`)
  check(
    'GET .../ws sem Upgrade responde 426 upgrade_required',
    noUpgrade.status === 426 && noUpgrade.data?.error === 'upgrade_required',
    `${noUpgrade.status} ${noUpgrade.text}`,
  )
  const foreignSocket = await upgradeStatus(`/api/rooms/${slug}/ws`, { Origin: OTHER_SITE })
  check('WebSocket com Origin de outro site responde 403', foreignSocket === 403, `status ${foreignSocket}`)
  const ownSocket = await upgradeStatus(`/api/rooms/${slug}/ws`, { Origin: base })
  check('WebSocket com Origin do próprio site é aceito (101)', ownSocket === 101, `status ${ownSocket}`)

  const page = await api('GET', `/r/${slug}`)
  check('fora de /api quem responde é o site (index.html)', page.status === 200 && page.type.includes('text/html'), `${page.status} ${page.type}`)
  const home = await api('GET', '/')
  const csp = home.headers.get('content-security-policy') ?? ''
  check(
    'o site sai com política de conteúdo restrita ao próprio endereço',
    ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'"].every((part) => csp.includes(part)) &&
      !csp.includes('unsafe'),
    csp || 'sem Content-Security-Policy',
  )
  check(
    'o site sai com os demais cabeçalhos de segurança',
    home.headers.get('x-content-type-options') === 'nosniff' &&
      home.headers.get('x-frame-options') === 'DENY' &&
      home.headers.get('referrer-policy') === 'no-referrer' &&
      (home.headers.get('strict-transport-security') ?? '').includes('max-age=') &&
      (home.headers.get('permissions-policy') ?? '').includes('camera=()'),
    show(Object.fromEntries(home.headers)),
  )
  check(
    'a página da sala pede para não ser indexada e leva a mesma política',
    (page.headers.get('x-robots-tag') ?? '').includes('noindex') &&
      (page.headers.get('content-security-policy') ?? '') === csp,
    show(Object.fromEntries(page.headers)),
  )
  const tag = (text, key) => new RegExp(`<meta\\s+property="${key}"\\s+content="([^"]*)"`).exec(text)?.[1] ?? ''
  const card = tag(page.text, 'og:image')
  check(
    'o link da sala leva a prévia da sala: o nome no título e o convite em português, sem endereço trocado',
    tag(page.text, 'og:title') === `Sala ${created.data?.name} · Pairmodoro` &&
      card === 'https://pairmodoro.com/og-room-pt-BR.png' &&
      tag(page.text, 'og:locale') === 'pt_BR' &&
      !page.text.includes('property="og:url"') &&
      !page.headers.get('etag'),
    `${tag(page.text, 'og:title')} / ${card || 'sem og:image'}`,
  )
  const gone = await api('GET', `/r/${slug.replace(/-[^-]+$/, '-bbbbbb')}`)
  check(
    'o link de uma sala que não existe fica com a prévia genérica do site',
    gone.status === 200 && tag(gone.text, 'og:image').endsWith('/og.png'),
    tag(gone.text, 'og:image') || 'sem og:image',
  )
  for (const file of ['/og.png', '/og-room-pt-BR.png', '/og-room-en.png', '/og-room-es.png']) {
    const image = await api('GET', file)
    check(
      `a imagem da prévia ${file} é servida como PNG e liberada para outros sites, ao contrário do resto`,
      image.status === 200 &&
        image.type.includes('image/png') &&
        !image.headers.get('cross-origin-resource-policy') &&
        home.headers.get('cross-origin-resource-policy') === 'same-origin',
      `${image.status} ${image.type} corp=${image.headers.get('cross-origin-resource-policy')} / site corp=${home.headers.get('cross-origin-resource-policy')}`,
    )
  }
  const hidden = await api('GET', '/_headers')
  check('o arquivo de cabeçalhos não é publicado como página', !hidden.text.includes('Content-Security-Policy'), hidden.text.slice(0, 80))

  section('MCP')
  /** Pedido JSON-RPC no formato dos clientes de 2025. A resposta pode vir em JSON ou em eventos (SSE). */
  const rpc = async (method, params = {}, headers = {}) => {
    const response = await api(
      'POST',
      '/mcp',
      { jsonrpc: '2.0', id: 1, method, params },
      { accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', ...headers },
    )
    const event = response.text.split('\n').filter((line) => line.startsWith('data:')).pop()
    return { ...response, data: response.data ?? (event ? JSON.parse(event.slice(5)) : null) }
  }
  const hello = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } })
  check('o servidor MCP se apresenta', hello.status === 200 && hello.data?.result?.serverInfo?.name === 'pairmodoro', `${hello.status} ${hello.text.slice(0, 200)}`)
  const listed = await rpc('tools/list')
  const toolNames = (listed.data?.result?.tools ?? []).map((tool) => tool.name).sort()
  check('lista as duas ferramentas', show(toolNames) === show(['create_room', 'get_room']), show(toolNames))
  const made = await rpc('tools/call', { name: 'create_room', arguments: { session: 'short' } })
  const madeLink = made.data?.result?.structuredContent?.link ?? ''
  const madeSlug = /\/r\/([^/]+)$/.exec(madeLink)?.[1] ?? ''
  const madePreview = SLUG.test(madeSlug) ? await api('GET', `/api/rooms/${madeSlug}`) : null
  check(
    'create_room cria uma sala de verdade, que a API encontra',
    madePreview?.status === 200 && madePreview.data?.phase === 'lobby' && madePreview.data?.rhythm === 'short',
    `${made.status} ${made.text.slice(0, 200)}`,
  )
  const seen = await rpc('tools/call', { name: 'get_room', arguments: { room: madeLink } })
  const seenRoom = seen.data?.result?.structuredContent
  check('get_room mostra a sala pelo link', seenRoom?.phase === 'lobby' && seenRoom?.people?.length === 0, seen.text.slice(0, 200))
  const auto = await rpc('tools/call', { name: 'create_room', arguments: { session: 'short', startOnJoin: true } })
  const autoSlug = /\/r\/([^/]+)$/.exec(auto.data?.result?.structuredContent?.link ?? '')?.[1] ?? ''
  const autoPreview = SLUG.test(autoSlug) ? await api('GET', `/api/rooms/${autoSlug}`) : null
  check(
    'com startOnJoin, a sala espera vazia e avisa que começa sozinha',
    autoPreview?.data?.phase === 'lobby' && autoPreview.data?.startsOnJoin === true,
    `${auto.status} ${auto.text.slice(0, 200)}`,
  )
  if (SLUG.test(autoSlug)) {
    const first = new Client('primeira', autoSlug)
    await first.opened
    const entered = await first.hello('Bia', 'blue')
    check(
      'a primeira pessoa a entrar já cai no primeiro foco',
      entered.state.phase === 'focus' && entered.state.cycle === 1 && entered.state.startOnJoin === undefined,
      show({ phase: entered.state.phase, cycle: entered.state.cycle }),
    )
    first.close()
  }
  const unknown = await rpc('tools/call', { name: 'get_room', arguments: { room: `sala-inexistente-${fakeCode()}` } })
  check('get_room avisa quando a sala não existe', unknown.data?.result?.isError === true, unknown.text.slice(0, 200))
  const foreign = await rpc('tools/list', {}, { origin: OTHER_SITE })
  check('o MCP recusa pedido de outro site no navegador (403)', foreign.status === 403, `${foreign.status}`)

  section('Entrada na sala')
  const guest = new Client('convidada', slug)
  const owner = new Client('dona', slug, ownerKey)
  await Promise.all([guest.opened, owner.opened])

  owner.send({ type: 'start' })
  await owner.error('not_joined')
  check('evento antes do hello responde erro not_joined', true)

  const guestAlone = await guest.hello('Bia', 'blue')
  check(
    'a convidada entra primeiro e fica com o controle provisório',
    guestAlone.state.members.length === 1 && guestAlone.state.adminId === guest.id,
    show(guestAlone.state),
  )

  const ownerJoined = await owner.hello('Ana', 'tomato')
  const guestSawOwner = await guest.state('a entrada da dona', (state) => state.members.length === 2)
  check(
    'quem criou a sala entra com a mesma ownerKey e vira admin',
    ownerJoined.state.adminId === owner.id && guestSawOwner.state.adminId === owner.id && owner.id !== guest.id,
    `adminId ${ownerJoined.state.adminId}, dona ${owner.id}, convidada ${guest.id}`,
  )
  check(
    'cada conexão recebe o próprio id em `you` e o relógio do servidor em `now`',
    guestSawOwner.you === guest.id && ownerJoined.you === owner.id && typeof ownerJoined.now === 'number',
  )
  const wire = show(ownerJoined)
  check(
    'o estado enviado não carrega as chaves secretas',
    !wire.includes(ownerKey) && !wire.includes(guest.key) && !('keys' in ownerJoined.state) && !('ownerKey' in ownerJoined.state),
  )

  section('Foco')
  guest.send({ type: 'start' })
  await guest.error('not_allowed')
  check('start de quem não é admin responde erro not_allowed', true)

  owner.send({ type: 'start' })
  const [ownerFocus, guestFocus] = await Promise.all([
    owner.state('o início do foco', (state) => state.phase === 'focus'),
    guest.state('o início do foco', (state) => state.phase === 'focus'),
  ])
  const focusEndsAt = ownerFocus.state.phaseEndsAt
  check(
    'start da admin: as duas conexões recebem phase "focus" com phaseEndsAt',
    guestFocus.state.phaseEndsAt === focusEndsAt && Math.abs(focusEndsAt - ownerFocus.now - focusMs) < 2000,
    `phaseEndsAt ${focusEndsAt}, now ${ownerFocus.now}`,
  )

  guest.send({ type: 'chat', text: 'oi no meio do foco' })
  await guest.error('wrong_phase')
  check('chat durante o foco responde erro wrong_phase', true)

  guest.send('ping')
  await guest.next('pong', (message) => message === 'pong')
  check('ping recebe pong', true)

  const junk = {
    'texto que não é JSON': 'isto não é json',
    'tipo desconhecido': { type: 'voar' },
    'campo com tipo errado': { type: 'away', on: 'sim' },
    'ritmo que não existe': { type: 'set_rhythm', rhythm: 'constructor' },
    'quadro maior que 2 KB': { type: 'set_task', text: 'x'.repeat(3000) },
    'quadro binário': new Uint8Array([1, 2, 3]),
  }
  for (const [name, frame] of Object.entries(junk)) {
    guest.send(frame)
    await guest.error('invalid')
    check(`${name} responde erro invalid`, true)
  }

  const secondTab = new Client('dona (2ª aba)', slug, ownerKey)
  const tabJoined = await secondTab.hello('Ana', 'tomato')
  check(
    'segunda aba com a mesma chave é a mesma pessoa, não um membro novo',
    tabJoined.you === owner.id && tabJoined.state.members.length === 2,
    `you ${tabJoined.you}, membros ${tabJoined.state.members.length}`,
  )
  secondTab.close()
  await secondTab.untilClosed()
  await sleep(500)
  const during = await api('GET', `/api/rooms/${slug}`)
  const d = during.data ?? {}
  check(
    'fechar uma das abas não desconecta a pessoa',
    d.members?.length === 2 && d.members.every((member) => member.connected),
    during.text,
  )
  check(
    'prévia durante o foco: fase, prazo e quem é admin',
    d.phase === 'focus' &&
      d.phaseEndsAt === focusEndsAt &&
      d.members?.filter((member) => member.admin).map((member) => member.name).join() === 'Ana' &&
      d.members.every((member) => Object.keys(member).length === 4),
    during.text,
  )

  // Fora do ritmo demo, a pausa não atrasa a virada que vem a seguir: quem vira é o skip.
  if (!demo) {
    owner.send({ type: 'pause' })
    await owner.state('o foco pausado', (state) => state.paused !== null)
    const paused = await api('GET', `/api/rooms/${slug}`)
    check(
      'prévia com o foco pausado diz quem pausou, pelo nome e sem o id',
      paused.data?.paused === true && paused.data?.pausedBy === 'Ana' && !paused.text.includes(owner.id),
      paused.text,
    )
    owner.send({ type: 'resume' })
    await owner.state('o foco retomado', (state) => state.paused === null)
  }

  section('Pausa')
  if (demo) {
    const waitMs = Math.max(0, focusEndsAt - Date.now())
    console.log(`          esperando ${Math.round(waitMs / 1000)} s em silêncio pelo fim do foco...`)
  } else {
    owner.send({ type: 'skip' })
  }
  const [ownerBreak, guestBreak] = await Promise.all([
    owner.state('a pausa', (state) => state.phase === 'break', focusMs + 15_000),
    guest.state('a pausa', (state) => state.phase === 'break', focusMs + 15_000),
  ])
  if (demo) {
    const late = ownerBreak.now - focusEndsAt
    check(
      'o alarme vira a sala para "break" nas duas conexões, sem nenhuma mensagem dos navegadores',
      guestBreak.state.phaseEndsAt === ownerBreak.state.phaseEndsAt && late >= 0 && late < 5000,
      `chegou ${late} ms depois do fim do foco`,
    )
    console.log(`          a virada chegou ${late} ms depois do prazo`)
    check(
      'a pausa começa no fim exato do foco e dura 45 s',
      ownerBreak.state.phaseStartedAt === focusEndsAt && ownerBreak.state.phaseEndsAt === focusEndsAt + breakMs,
      show(ownerBreak.state),
    )
  } else {
    check('skip da admin leva as duas conexões para "break"', guestBreak.state.phase === 'break')
  }
  check(
    'depois de dormir, a sala ainda sabe que as duas pessoas estão conectadas',
    ownerBreak.state.members.length === 2 && ownerBreak.state.members.every((member) => member.connected),
    show(ownerBreak.state.members),
  )
  const inBreak = await api('GET', `/api/rooms/${slug}`)
  check(
    demo
      ? 'prévia da pausa conta os 2 tomates do foco que acabou'
      : 'prévia da pausa depois de pular o foco não conta colheita',
    inBreak.data?.phase === 'break' && inBreak.data?.lastHarvest === (demo ? 2 : null) && inBreak.data?.pausedBy === null,
    inBreak.text,
  )

  guest.send({ type: 'chat', text: 'café?' })
  const hasChat = (state) => state.chat.some((line) => line.text === 'café?' && line.memberId === guest.id)
  await Promise.all([owner.state('o chat da pausa', hasChat), guest.state('o chat da pausa', hasChat)])
  check('chat na pausa chega às duas conexões', true)

  owner.send({ type: 'react', emoji: 'coffee' })
  const isReaction = (message) =>
    message?.type === 'reaction' && message.memberId === owner.id && message.emoji === 'coffee'
  await Promise.all([owner.next('a reação', isReaction), guest.next('a reação', isReaction)])
  check('reação chega às duas conexões', true)

  section('Lotação, expulsão e saída')
  const extras = []
  for (let index = 0; index < CAPACITY - 2; index += 1) {
    const extra = new Client(`extra ${index + 1}`, slug)
    await extra.hello(`Extra ${index + 1}`, 'green')
    extras.push(extra)
  }
  const full = await api('GET', `/api/rooms/${slug}`)
  check(
    'com 8 pessoas a prévia diz full: true',
    full.data?.members?.length === CAPACITY && full.data.full === true,
    full.text,
  )

  const ninth = new Client('nona pessoa', slug)
  await ninth.opened
  ninth.send({ type: 'hello', key: ninth.key, name: 'Nona', color: 'pink' })
  await ninth.next('a recusa', (message) => message?.type === 'rejected' && message.reason === 'full')
  const ninthClosed = await ninth.untilClosed()
  check(
    'a nona pessoa recebe rejected "full" e a conexão fecha com 4001',
    ninthClosed.code === CLOSE_REJECTED,
    `código ${ninthClosed.code}`,
  )

  const badHello = new Client('hello inválido', slug)
  await badHello.opened
  badHello.send({ type: 'hello', key: badHello.key, name: '   ', color: 'blue' })
  await badHello.next('a recusa', (message) => message?.type === 'rejected' && message.reason === 'invalid')
  check('hello sem nome recebe rejected "invalid" e fecha com 4001', (await badHello.untilClosed()).code === CLOSE_REJECTED)

  for (const [name, key] of Object.entries({ curta: 'curta', '"__proto__"': '__proto__', 'com espaço': `${randomUUID()} x` })) {
    const badKey = new Client(`chave ${name}`, slug, key)
    await badKey.opened
    badKey.send({ type: 'hello', key, name: 'Intrusa', color: 'blue' })
    await badKey.next('a recusa', (message) => message?.type === 'rejected' && message.reason === 'invalid')
    check(`hello com chave ${name} recebe rejected "invalid" e fecha com 4001`, (await badKey.untilClosed()).code === CLOSE_REJECTED)
  }
  const afterBadKeys = await api('GET', `/api/rooms/${slug}`)
  check(
    'as chaves recusadas não ocuparam lugar na sala',
    afterBadKeys.data?.members?.length === CAPACITY && !afterBadKeys.text.includes('Intrusa'),
    afterBadKeys.text,
  )

  owner.send({ type: 'set_goal', text: 'Fechar\u202e o \u200bPR\u0007' })
  const cleaned = await owner.state('a meta limpa', (state) => state.goal !== '')
  check('caracteres invisíveis e de controle são tirados dos textos', cleaned.state.goal === 'Fechar o PR', show(cleaned.state.goal))

  const [kicked, leaver, hasty, flooder] = extras
  guest.send({ type: 'kick', memberId: kicked.id })
  await guest.error('not_allowed')
  check('kick de quem não é admin responde erro not_allowed', true)

  owner.send({ type: 'kick', memberId: kicked.id })
  await kicked.next('o aviso de expulsão', (message) => message?.type === 'rejected' && message.reason === 'kicked')
  const kickedClosed = await kicked.untilClosed()
  await owner.state('a sala sem a pessoa expulsa', (state) => !state.members.some((member) => member.id === kicked.id))
  check(
    'kick da admin: a pessoa recebe rejected "kicked" e a conexão fecha com 4002',
    kickedClosed.code === CLOSE_KICKED,
    `código ${kickedClosed.code}`,
  )

  leaver.send({ type: 'leave' })
  const leaverClosed = await leaver.untilClosed()
  await owner.state('a sala sem quem saiu', (state) => !state.members.some((member) => member.id === leaver.id))
  check('leave fecha a conexão de quem saiu com 4003', leaverClosed.code === CLOSE_LEFT, `código ${leaverClosed.code}`)

  section('Limites de abuso')
  for (let index = 0; index < 25; index += 1) hasty.send({ type: 'away', on: index % 2 === 0 })
  await hasty.error('too_fast')
  check('mais de 20 eventos em 10 s na mesma conexão responde erro too_fast', true)
  owner.send({ type: 'set_task', text: 'seguir trabalhando' })
  await owner.state('a tarefa da dona', (state) =>
    state.members.some((member) => member.id === owner.id && member.task === 'seguir trabalhando'),
  )
  check('o limite é por conexão: as outras pessoas seguem normalmente', true)

  for (let index = 0; index < 130; index += 1) flooder.send({ type: 'toggle_done' })
  const floodClosed = await flooder.untilClosed()
  check(
    'quem insiste (mais de 100 quadros em 10 s) perde a conexão com 1008',
    floodClosed.code === CLOSE_POLICY_VIOLATION,
    `código ${floodClosed.code}`,
  )

  section('Admin sem conexão')
  owner.close()
  const takeover = await guest.state(
    'a queda da admin',
    (state) => state.members.some((member) => member.id === owner.id && !member.connected),
  )
  check(
    'quando a admin cai, a outra pessoa vira actingAdminId (e adminId não muda)',
    takeover.state.actingAdminId === guest.id && takeover.state.adminId === owner.id,
    `actingAdminId ${takeover.state.actingAdminId}, adminId ${takeover.state.adminId}`,
  )
  guest.send({ type: 'set_goal', text: 'terminar o relatório' })
  await guest.state('a meta', (state) => state.goal === 'terminar o relatório')
  check('quem assumiu consegue usar os controles de admin', true)

  const ownerBack = new Client('dona (de volta)', slug, ownerKey)
  const back = await ownerBack.hello('Ana', 'tomato')
  check(
    'a admin volta com a mesma chave, com o mesmo id, e retoma o controle',
    back.you === owner.id && back.state.adminId === owner.id && back.state.actingAdminId === null,
    `you ${back.you}, actingAdminId ${back.state.actingAdminId}`,
  )

  if (flags.has('--full') && demo) {
    section('Resto da sessão (--full)')
    console.log('          esperando a pausa, o segundo foco, a pausa final e o fim: perto de 3 minutos...')
    const second = await guest.state('o segundo foco', (state) => state.phase === 'focus' && state.cycle === 2, breakMs + 15_000)
    check('o alarme começa o segundo foco e o chat da pausa continua à vista', second.state.chat.some((line) => line.text === 'café?'), show(second.state.chat))
    const final = await guest.state('a pausa final', (state) => state.phase === 'break' && state.cycle === 2, focusMs + 15_000)
    check(
      'depois do último foco vem a pausa final, mais longa',
      final.state.phaseEndsAt - final.state.phaseStartedAt === finalBreakMs,
      `duração ${final.state.phaseEndsAt - final.state.phaseStartedAt} ms`,
    )
    const ended = await guest.state('o fim da sessão', (state) => state.phase === 'ended', finalBreakMs + 15_000)
    check(
      'o alarme encerra a sessão quando a pausa final zera',
      ended.state.phaseEndsAt === null && ended.state.focusedMs === 2 * focusMs && ended.state.chat.length === 0,
      `focusedMs ${ended.state.focusedMs}, chat ${ended.state.chat.length}`,
    )
  }

  if (flags.has('--burst')) {
    section('Limite de criação de salas (--burst)')
    let limited = null
    let made = 0
    for (let index = 0; index < 40 && !limited; index += 1) {
      const burst = await api('POST', '/api/rooms', { rhythm: 'long', locale: 'en', ownerKey })
      if (burst.status === 429) limited = burst
      else if (burst.status === 201) made += 1
    }
    check(
      `criação em rajada responde 429 rate_limited (depois de ${made} salas)`,
      limited?.data?.error === 'rate_limited' && limited.headers.get('retry-after') === '60',
      limited ? limited.text : 'nenhum 429 em 40 tentativas',
    )

    section('Limite de consultas a salas (--burst)')
    // Duas camadas seguram quem sai testando endereços: o limitador do Worker (resposta JSON
    // do contrato) e, em produção, a regra de limite do WAF, que barra a rajada antes de o
    // Worker ser chamado (página da Cloudflare). Em produção o limitador do Worker é
    // aproximado e demora a reagir, então quem responde primeiro costuma ser o WAF.
    let blocked = null
    let looked = 0
    const burstStart = Date.now()
    while (!blocked && Date.now() - burstStart < 30_000) {
      const probes = await Promise.all(
        Array.from({ length: 25 }, () => api('GET', `/api/rooms/fumaca-de-teste-${fakeCode()}`)),
      )
      blocked = probes.find((probe) => probe.status === 429) ?? null
      looked += probes.filter((probe) => probe.status !== 429).length
    }
    const byWorker = blocked?.data?.error === 'rate_limited' && blocked.headers.get('retry-after') === '60'
    const byEdge = Boolean(blocked) && blocked.data === null && blocked.headers.get('server') === 'cloudflare'
    check(
      `testar endereços em rajada é barrado com 429 (depois de ${looked} consultas, ${byWorker ? 'pelo Worker' : 'pelo WAF'})`,
      byWorker || byEdge,
      blocked ? blocked.text.slice(0, 120) : `nenhum 429 em ${looked} consultas`,
    )
    let blockedSocket = 0
    for (let attempt = 0; attempt < 15 && blockedSocket !== 429; attempt += 1) {
      blockedSocket = await upgradeStatus(`/api/rooms/${slug}/ws`)
    }
    check('com o limite estourado, o WebSocket também responde 429', blockedSocket === 429, `status ${blockedSocket}`)
  }
}

try {
  await main()
} catch (error) {
  failed += 1
  console.log(`  FALHOU  interrompido: ${error instanceof Error ? error.message : error}`)
} finally {
  for (const client of clients) client.close()
}

console.log(`\n${passed + failed} verificações, ${failed} ${failed === 1 ? 'falha' : 'falhas'}`)
process.exitCode = failed === 0 ? 0 : 1
