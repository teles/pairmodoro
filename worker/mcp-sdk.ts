/**
 * O servidor MCP pela biblioteca oficial. Só carrega quando o caminho rápido de `mcp.ts` não
 * dá conta do pedido: a revisão 2026-07-28 do protocolo, pedidos em lote, argumentos que não
 * conferem, métodos que o caminho rápido não conhece e as respostas de erro. Carregar a
 * biblioteca e o zod custa dezenas de milissegundos de CPU na primeira vez em cada isolate.
 *
 * Cada pedido monta um servidor novo, sem sessão guardada, do jeito que a biblioteca
 * recomenda para Workers. As ferramentas em si moram em `mcp-tools.ts`.
 */
import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import * as z from 'zod'
import { MAX_GOAL_LENGTH } from '../shared/protocol.ts'
import {
  CREATE_ANNOTATIONS,
  createRoomTool,
  getRoomTool,
  INSTRUCTIONS,
  LOCALES,
  MAX_BODY_BYTES,
  MAX_ROOM_TEXT,
  PHASES,
  ROOM_ANNOTATIONS,
  serverInfo,
  SESSIONS,
  TEXT,
} from './mcp-tools.ts'

const createInput = z.object({
  session: z.enum(SESSIONS).default('short').describe(TEXT.session),
  language: z.enum(LOCALES).default('en').describe(TEXT.language),
  goal: z.string().max(MAX_GOAL_LENGTH).optional().describe(TEXT.goal),
  startOnJoin: z.boolean().default(false).describe(TEXT.startOnJoin),
})

const createOutput = z.object({
  link: z.string(),
  name: z.string(),
  session: z.string(),
  focusMinutes: z.number(),
  cycles: z.number(),
  startOnJoin: z.boolean(),
})

const roomInput = z.object({
  room: z.string().max(MAX_ROOM_TEXT).describe(TEXT.room),
})

const roomOutput = z.object({
  link: z.string(),
  name: z.string(),
  session: z.string(),
  phase: z.enum(PHASES).describe(TEXT.phase),
  cycle: z.number().describe(TEXT.cycle),
  cycles: z.number(),
  secondsLeft: z.number().nullable().describe(TEXT.secondsLeft),
  paused: z.boolean(),
  goal: z.string(),
  people: z.array(z.object({ name: z.string(), host: z.boolean(), online: z.boolean() })),
  capacity: z.number(),
  full: z.boolean(),
  basket: z.number().describe(TEXT.basket),
  startsOnJoin: z.boolean().describe(TEXT.startsOnJoin),
})

function buildServer(env: Env, request: Request): McpServer {
  const server = new McpServer(serverInfo(env), { instructions: INSTRUCTIONS })

  server.registerTool(
    'create_room',
    {
      title: TEXT.createTitle,
      description: TEXT.createDescription,
      inputSchema: createInput,
      outputSchema: createOutput,
      annotations: CREATE_ANNOTATIONS,
    },
    async (args) => (await createRoomTool(env, request, args)) as CallToolResult,
  )

  server.registerTool(
    'get_room',
    {
      title: TEXT.roomTitle,
      description: TEXT.roomDescription,
      inputSchema: roomInput,
      outputSchema: roomOutput,
      annotations: ROOM_ANNOTATIONS,
    },
    async (args) => (await getRoomTool(env, args)) as CallToolResult,
  )

  return server
}

/** Responde pela biblioteca. A conferência de origem e o limite de pedidos já passaram em `mcp.ts`. */
export async function sdkResponse(request: Request, env: Env): Promise<Response> {
  const handler = createMcpHandler(() => buildServer(env, request), {
    maxRequestBodySize: MAX_BODY_BYTES,
    // Só o tipo do erro: a mensagem pode trazer o que a pessoa mandou, como o link de uma sala.
    onerror: (error) => console.warn(JSON.stringify({ mcp: 'error', name: error.name })),
  })
  return handler.fetch(request)
}
