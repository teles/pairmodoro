/**
 * O caminho rápido de `mcp.ts` tem de responder exatamente como a biblioteca oficial
 * (`mcp-sdk.ts`): mesmo status, mesmos cabeçalhos, mesmo texto. E, no que foge do comum,
 * tem de passar a vez para a biblioteca. Se a biblioteca mudar o formato numa atualização,
 * é aqui que aparece.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomPreview } from '../shared/preview.ts'
import { withApiHeaders } from './http.ts'
import { LEGACY_VERSIONS, quickAnswer } from './mcp.ts'
import { sdkResponse } from './mcp-sdk.ts'

const PREVIEW = {
  slug: 'lontra-calma-k7m2xq',
  name: 'lontra-calma',
  rhythm: 'long',
  phase: 'focus',
  cycle: 2,
  cycles: 4,
  phaseEndsAt: 1_750_000,
  paused: false,
  pausedBy: null,
  remainingMs: 750_000,
  now: 1_000_000,
  goal: 'Fechar o fluxo',
  members: [
    { name: 'Ana', color: 'tomato', admin: true, connected: true },
    { name: 'Bruno', color: 'leaf', admin: false, connected: false },
  ],
  capacity: 8,
  full: false,
  harvest: 6,
  lastHarvest: null,
  startsOnJoin: false,
} satisfies RoomPreview

interface Options {
  room?: RoomPreview | null
  allowCreate?: boolean
  created?: boolean
}

function environment({ room = PREVIEW, allowCreate = true, created = true }: Options = {}): Env {
  return {
    ROOMS: { getByName: () => ({ create: async () => created, preview: async () => room }) },
    CREATE_LIMITER: { limit: async () => ({ success: allowCreate }) },
    MCP_LIMITER: { limit: async () => ({ success: true }) },
  } as unknown as Env
}

interface Shape {
  method?: string
  headers?: Record<string, string>
  body?: string
}

function request({ method = 'POST', headers = {}, body }: Shape): Request {
  return new Request('https://pairmodoro.com/mcp', {
    method,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    ...(body !== undefined && { body }),
  })
}

const rpc = (method: string, params?: unknown, id: unknown = 1) =>
  JSON.stringify({ jsonrpc: '2.0', id, method, ...(params !== undefined && { params }) })
/** Aviso: um pedido sem `id`, que não espera resposta. */
const notice = (method: string, params?: unknown) => JSON.stringify({ jsonrpc: '2.0', method, ...(params !== undefined && { params }) })
const call = (name: string, args: unknown) => rpc('tools/call', { name, arguments: args })

async function snapshot(response: Response) {
  return { status: response.status, headers: [...response.headers].sort(), text: await response.text() }
}

beforeEach(() => {
  // Nomes e códigos de sala sorteados iguais nos dois caminhos, seja qual for a ordem dos sorteios.
  vi.spyOn(Math, 'random').mockReturnValue(0.42)
  vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
    const bytes = new Uint8Array((array as ArrayBufferView).buffer)
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = (index * 37 + 11) % 256
    return array
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => vi.restoreAllMocks())

const SAME: [string, Shape, Options?][] = [
  ...[...LEGACY_VERSIONS, '2099-01-01'].map((version): [string, Shape] => [
    `initialize ${version}`,
    { body: rpc('initialize', { protocolVersion: version, capabilities: {}, clientInfo: { name: 'teste', version: '1.0.0' } }) },
  ]),
  ['initialize com id em texto', { body: rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } }, 'a') }],
  ['aviso de pronto', { body: notice('notifications/initialized'), headers: { 'mcp-protocol-version': '2025-06-18' } }],
  ['aviso de cancelamento', { body: notice('notifications/cancelled', { requestId: 3, reason: 'x' }) }],
  ['ping', { body: rpc('ping') }],
  ['ping com params vazio', { body: rpc('ping', {}) }],
  ...LEGACY_VERSIONS.map((version): [string, Shape] => [`tools/list ${version}`, { body: rpc('tools/list'), headers: { 'mcp-protocol-version': version } }]),
  ['tools/list com progressToken', { body: rpc('tools/list', { _meta: { progressToken: 'p' } }) }],
  ['create_room sem argumentos', { body: call('create_room', {}) }],
  ['create_room longa em português com meta', { body: call('create_room', { session: 'long', language: 'pt-BR', goal: 'Fechar o fluxo' }) }],
  ['create_room que começa ao entrar', { body: call('create_room', { startOnJoin: true, language: 'es' }) }],
  ['create_room com campo a mais', { body: call('create_room', { session: 'short', extra: 'ignorado' }) }],
  ['create_room com limite estourado', { body: call('create_room', {}) }, { allowCreate: false }],
  ['create_room sem conseguir criar', { body: call('create_room', {}) }, { created: false }],
  ['get_room pelo link', { body: call('get_room', { room: 'https://pairmodoro.com/r/lontra-calma-k7m2xq?ref=chat' }) }],
  ['get_room pelo código em maiúsculas', { body: call('get_room', { room: 'LONTRA-CALMA-K7M2XQ' }) }],
  ['get_room com texto que não é sala', { body: call('get_room', { room: 'https://example.com/qualquer coisa' }) }],
  ['get_room de sala que não existe', { body: call('get_room', { room: 'lontra-calma-k7m2xq' }) }, { room: null }],
  [
    'get_room de sala na antessala que começa ao entrar',
    { body: call('get_room', { room: 'lontra-calma-k7m2xq' }) },
    { room: { ...PREVIEW, phase: 'lobby', members: [], startsOnJoin: true } as RoomPreview },
  ],
  ['tools/call com progressToken', { body: rpc('tools/call', { name: 'get_room', arguments: { room: 'lontra-calma-k7m2xq' }, _meta: { progressToken: 7 } }) }],
]

const LIBRARY: [string, Shape][] = [
  ['GET', { method: 'GET' }],
  ['DELETE', { method: 'DELETE' }],
  ['Accept só com JSON', { body: rpc('ping'), headers: { accept: 'application/json' } }],
  ['corpo em texto simples', { body: rpc('ping'), headers: { 'content-type': 'text/plain' } }],
  ['versão desconhecida no cabeçalho', { body: rpc('ping'), headers: { 'mcp-protocol-version': '2025-01-01' } }],
  ['versão de 2026 no cabeçalho', { body: rpc('ping'), headers: { 'mcp-protocol-version': '2026-07-28' } }],
  ['cabeçalho Mcp-Method', { body: rpc('ping'), headers: { 'mcp-method': 'ping' } }],
  ['lote', { body: `[${rpc('ping')}]` }],
  ['JSON quebrado', { body: '{"jsonrpc":' }],
  ['corpo grande demais', { body: rpc('ping', { padding: 'x'.repeat(70_000) }) }],
  ['envelope de 2026 no _meta', { body: rpc('ping', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } }) }],
  ['initialize sem clientInfo', { body: rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} }) }],
  ['tools/list com cursor', { body: rpc('tools/list', { cursor: 'x' }) }],
  ['ferramenta desconhecida', { body: call('delete_room', {}) }],
  ['sessão de demonstração', { body: call('create_room', { session: 'demo' }) }],
  ['meta longa demais', { body: call('create_room', { goal: 'x'.repeat(81) }) }],
  ['meta nula', { body: call('create_room', { goal: null }) }],
  ['startOnJoin em texto', { body: call('create_room', { startOnJoin: 'yes' }) }],
  ['create_room sem arguments', { body: rpc('tools/call', { name: 'create_room' }) }],
  ['get_room sem sala', { body: call('get_room', {}) }],
  ['get_room com texto longo demais', { body: call('get_room', { room: 'x'.repeat(301) }) }],
  ['método desconhecido', { body: rpc('resources/list') }],
  ['id nulo', { body: rpc('ping', undefined, null) }],
  ['id fracionário', { body: rpc('ping', undefined, 1.5) }],
]

describe('caminho rápido do MCP', () => {
  it.each(SAME)('%s: responde igual à biblioteca', async (_label, shape, options) => {
    const quick = await quickAnswer(request(shape), environment(options))
    expect(quick).not.toBeNull()
    const library = withApiHeaders(await sdkResponse(request(shape), environment(options)))
    expect(await snapshot(withApiHeaders(quick as Response))).toEqual(await snapshot(library))
  })

  it.each(LIBRARY)('%s: deixa a biblioteca responder', async (_label, shape) => {
    expect(await quickAnswer(request(shape), environment())).toBeNull()
  })
})
