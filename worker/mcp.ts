/**
 * Servidor MCP em `/mcp`, para assistentes de IA (Claude, ChatGPT, Cursor...). As ferramentas
 * estão em `mcp-tools.ts`.
 *
 * Dois caminhos. Os pedidos de sempre dos clientes de 2025 (apresentação, aviso de pronto,
 * ping, lista de ferramentas e as duas ferramentas com argumentos certos) têm resposta escrita
 * à mão, no mesmo formato da biblioteca oficial. O resto vai para a biblioteca (`mcp-sdk.ts`),
 * que só carrega nessa hora: a revisão 2026-07-28 do protocolo, argumentos que não
 * conferem, métodos desconhecidos e as respostas de erro. Carregar a biblioteca e o zod gasta
 * dezenas de milissegundos de CPU no primeiro pedido de cada isolate, acima dos 10 ms por
 * pedido do plano gratuito; o caminho rápido gasta menos de 1 ms.
 *
 * Lotes (um array de mensagens no corpo) são recusados antes dos dois caminhos.
 *
 * Na dúvida, o caminho rápido devolve `null` e a biblioteca responde. O teste
 * `mcp-parity.test.ts` confere que as duas respostas saem iguais, byte a byte.
 */
import { clientKey, isFromAnotherSite } from './guard.ts'
import { audit, fail, withApiHeaders } from './http.ts'
import { createRoomTool, getRoomTool, INSTRUCTIONS, MAX_BODY_BYTES, readCreateArgs, readRoomArgs, serverInfo, TOOLS } from './mcp-tools.ts'

/** Versões de 2025 que a biblioteca aceita, na ordem de preferência dela. */
export const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05', '2024-10-07']
const LATEST_VERSION = LEGACY_VERSIONS[0]
/** Chaves de `_meta` que marcam um pedido da revisão 2026-07-28: esse fica com a biblioteca. */
const MODERN_META_KEYS = [
  'io.modelcontextprotocol/protocolVersion',
  'io.modelcontextprotocol/clientInfo',
  'io.modelcontextprotocol/clientCapabilities',
  'io.modelcontextprotocol/logLevel',
]

type Id = string | number

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Uma resposta JSON-RPC no formato de eventos, com os campos na ordem da biblioteca. */
function answerWith(id: Id, result: unknown): Response {
  return new Response(`event: message\ndata: ${JSON.stringify({ result, jsonrpc: '2.0', id })}\n\n`, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  })
}

/** Os cabeçalhos que um pedido de 2025 pode trazer sem sair do caminho rápido. */
function isPlainLegacyPost(request: Request): boolean {
  if (request.method !== 'POST') return false
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') return false
  const accept = request.headers.get('accept') ?? ''
  if (!accept.includes('application/json') || !accept.includes('text/event-stream')) return false
  if (request.headers.has('mcp-method') || request.headers.has('mcp-name')) return false
  const version = request.headers.get('mcp-protocol-version')
  return version === null || LEGACY_VERSIONS.includes(version)
}

function hasModernMeta(params: Record<string, unknown>): boolean {
  if (!('_meta' in params)) return false
  const meta = params._meta
  return !isRecord(meta) || MODERN_META_KEYS.some((key) => key in meta)
}

/**
 * Lê o corpo de uma cópia do pedido, até `MAX_BODY_BYTES`; o original segue intacto para a
 * biblioteca. Passou do limite, para de ler sem cancelar a cópia: cancelar uma cópia só
 * termina quando o original também é cancelado, e o pedido ficaria parado esperando.
 */
async function peekBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return null
  const body = request.clone().body
  if (!body) return null
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      size += value.byteLength
      if (size > MAX_BODY_BYTES) return null
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    reader.releaseLock()
  }
}

/** O caminho rápido. `null` quando o pedido foge do comum, para a biblioteca responder. */
export async function quickAnswer(request: Request, env: Env, peeked?: string | null): Promise<Response | null> {
  if (!isPlainLegacyPost(request)) return null
  const text = peeked === undefined ? await peekBody(request) : peeked
  if (text === null) return null
  let message: unknown
  try {
    message = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return null
  const params = message.params === undefined ? {} : message.params
  if (!isRecord(params) || hasModernMeta(params)) return null

  // Aviso, sem resposta: a biblioteca aceita e não faz nada com ele.
  if (!('id' in message)) return message.method.startsWith('notifications/') ? new Response(null, { status: 202 }) : null
  const { id } = message
  if (typeof id !== 'string' && !Number.isSafeInteger(id)) return null

  switch (message.method) {
    case 'initialize': {
      const { protocolVersion, capabilities, clientInfo } = params
      if (typeof protocolVersion !== 'string' || !isRecord(capabilities) || !isRecord(clientInfo)) return null
      if (typeof clientInfo.name !== 'string' || typeof clientInfo.version !== 'string') return null
      return answerWith(id as Id, {
        protocolVersion: LEGACY_VERSIONS.includes(protocolVersion) ? protocolVersion : LATEST_VERSION,
        capabilities: { tools: { listChanged: true } },
        serverInfo: serverInfo(env),
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return answerWith(id as Id, {})
    case 'tools/list':
      return 'cursor' in params ? null : answerWith(id as Id, { tools: TOOLS })
    case 'tools/call': {
      if (params.name === 'create_room') {
        const args = readCreateArgs(params.arguments)
        return args ? answerWith(id as Id, await createRoomTool(env, request, args)) : null
      }
      if (params.name === 'get_room') {
        const args = readRoomArgs(params.arguments)
        return args ? answerWith(id as Id, await getRoomTool(env, args)) : null
      }
      return null
    }
    default:
      return null
  }
}

/** Um corpo JSON que começa com `[` é um lote (ou não é JSON válido): nos dois casos, não segue. */
const BATCH_START = /^[\t\n\r ]*\[/

/**
 * Lotes saíram do MCP na revisão 2025-06-18. Aqui nenhuma versão os aceita: cada pedido HTTP
 * leva uma mensagem só, para o limite de pedidos valer por chamada.
 */
function refuseBatch(): Response {
  const error = { code: -32600, message: 'Invalid Request: batches are not accepted. Send one JSON-RPC message per request.' }
  return new Response(JSON.stringify({ jsonrpc: '2.0', error, id: null }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  })
}

export async function mcp(request: Request, env: Env): Promise<Response> {
  // Clientes MCP não mandam `Origin`. Quando ele vem, é uma página no navegador de alguém:
  // só o próprio site passa, para outro site não usar os visitantes dele (a regra da especificação).
  if (isFromAnotherSite(request)) {
    audit('cross_site', { route: 'mcp' })
    return fail(403, 'forbidden')
  }
  const { success } = await env.MCP_LIMITER.limit({ key: clientKey(request) })
  if (!success) {
    audit('rate_limited', { route: 'mcp' })
    return fail(429, 'rate_limited', { 'retry-after': '60' })
  }
  // O limite acima desconta um por pedido HTTP: um lote faria muitas chamadas com um desconto só.
  const text = request.method === 'POST' ? await peekBody(request) : null
  if (text !== null && BATCH_START.test(text)) {
    audit('batch_refused', { route: 'mcp' })
    return withApiHeaders(refuseBatch())
  }
  const quick = await quickAnswer(request, env, text)
  if (quick) return withApiHeaders(quick)
  const { sdkResponse } = await import('./mcp-sdk.ts')
  return withApiHeaders(await sdkResponse(request, env))
}
