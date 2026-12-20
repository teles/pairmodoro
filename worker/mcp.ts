/**
 * Servidor MCP em `/mcp`, para assistentes de IA (Claude, ChatGPT, Cursor...).
 *
 * Duas ferramentas, só com o que qualquer pessoa já faz pelo site, sem conta e sem login:
 * criar uma sala e ver como uma sala está, pelo link. Ninguém entra na sala pelo MCP: o
 * assistente devolve o link, e quem abre primeiro vira o anfitrião, como nas salas do Slack.
 * Com `startOnJoin`, o primeiro foco começa quando essa pessoa entra, sem passar pela antessala.
 * A consulta mostra só a prévia pública (a mesma de `GET /api/rooms/{slug}`): nada de
 * tarefas, chat ou ids.
 *
 * Cada pedido monta um servidor novo, sem sessão guardada, do jeito que a biblioteca
 * oficial recomenda para Workers. Os textos ficam em inglês: quem lê é o assistente, que
 * responde à pessoa no idioma dela.
 */
import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import * as z from 'zod'
import { isValidSlug, roomCandidates, type NameLocale } from '../shared/names.ts'
import type { RoomPreview } from '../shared/preview.ts'
import { MAX_GOAL_LENGTH, MAX_MEMBERS, RHYTHMS, ROOM_TTL_MS, type Phase, type RhythmId } from '../shared/protocol.ts'
import { clientKey, isFromAnotherSite } from './guard.ts'
import { audit, fail, publicOrigin, withApiHeaders } from './http.ts'

/** Os pedidos das ferramentas são pequenos: um corpo maior nem chega a ser lido. */
const MAX_BODY_BYTES = 64 * 1024
const MINUTE = 60 * 1000
const TTL_DAYS = Math.round(ROOM_TTL_MS / (24 * 60 * MINUTE))
const LOCALES = ['en', 'pt-BR', 'es'] as const satisfies readonly NameLocale[]

const INSTRUCTIONS = [
  'Pairmodoro is a group pomodoro timer: 2 to 8 people focus on one shared clock, and the chat opens only on the break.',
  'create_room returns a link to share. Nobody joins through these tools: people open the link in a browser,',
  'and the first person to open it becomes the host and starts the session.',
  'With startOnJoin, the first focus starts by itself as soon as the first person opens the link.',
  'get_room shows what anyone with the link can already see. Tasks and chat are never available here.',
].join(' ')

function orphanKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function describeSession(rhythm: RhythmId): string {
  const { focusMs, breakMs, finalBreakMs, cycles } = RHYTHMS[rhythm]
  const minutes = (ms: number) => `${Math.round(ms / MINUTE)}-minute`
  if (cycles === 1) return `one ${minutes(focusMs)} focus and a ${minutes(finalBreakMs)} break`
  return `${cycles} ${minutes(focusMs)} focuses with ${minutes(breakMs)} breaks and a ${minutes(finalBreakMs)} break at the end`
}

function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Aceita o link inteiro, só o caminho ou só o código. `null` se não parecer uma sala. */
export function roomSlug(value: string): string | null {
  const text = value.trim().toLowerCase()
  const match = /(?:^|\/)r\/([^/?#\s]+)/.exec(text)
  const slug = match ? match[1] : text
  return isValidSlug(slug) ? slug : null
}

const sessionInput = z
  .enum(['short', 'long'])
  .default('short')
  .describe(`short: ${describeSession('short')}. long: ${describeSession('long')}.`)

const createInput = z.object({
  session: sessionInput,
  language: z
    .enum(LOCALES)
    .default('en')
    .describe('Language of the words in the room name, like "calm-otter" in English. The room itself follows each visitor\'s language.'),
  goal: z
    .string()
    .max(MAX_GOAL_LENGTH)
    .optional()
    .describe('Optional goal for the session, shown to everyone at the top of the room.'),
  startOnJoin: z
    .boolean()
    .default(false)
    .describe(
      'Start the first focus as soon as the first person opens the link, skipping the lobby where people gather before the host starts. ' +
        'Use it when the person asks to start right away.',
    ),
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
  room: z
    .string()
    .max(300)
    .describe('The room link, like https://pairmodoro.com/r/calm-otter-k7m2xq, or just its code, calm-otter-k7m2xq.'),
})

const PHASES = ['lobby', 'focus', 'break', 'ended'] as const satisfies readonly Phase[]

const roomOutput = z.object({
  link: z.string(),
  name: z.string(),
  session: z.string(),
  phase: z.enum(PHASES).describe('lobby: waiting for the host to start, or for the first person when startsOnJoin. focus, break, or ended.'),
  cycle: z.number().describe('Current focus, counting from 1.'),
  cycles: z.number(),
  secondsLeft: z.number().nullable().describe('Time left in the current focus or break. Null in the lobby and after the end.'),
  paused: z.boolean(),
  goal: z.string(),
  people: z.array(z.object({ name: z.string(), host: z.boolean(), online: z.boolean() })),
  capacity: z.number(),
  full: z.boolean(),
  basket: z.number().describe("Tomatoes in the room's basket: one per person for each focus done together."),
  startsOnJoin: z.boolean().describe('The room is still empty and the first focus starts as soon as someone opens the link.'),
})

type RoomOutput = z.infer<typeof roomOutput>

function problem(text: string): CallToolResult {
  return { content: [{ type: 'text', text }], isError: true }
}

export function roomSummary(preview: RoomPreview, link: string): RoomOutput {
  const running = preview.phase === 'focus' || preview.phase === 'break'
  return {
    link,
    name: preview.name,
    session: preview.rhythm,
    phase: preview.phase,
    cycle: preview.cycle,
    cycles: preview.cycles,
    secondsLeft: running ? Math.ceil(preview.remainingMs / 1000) : null,
    paused: preview.paused,
    goal: preview.goal,
    people: preview.members.map((member) => ({ name: member.name, host: member.admin, online: member.connected })),
    capacity: preview.capacity,
    full: preview.full,
    basket: preview.harvest,
    startsOnJoin: preview.startsOnJoin,
  }
}

export function describeRoom(room: RoomOutput): string {
  const lines = [`Room ${room.name} (${room.link}), ${room.session} session.`]
  const left = room.secondsLeft === null ? '' : clock(room.secondsLeft * 1000)
  const where = `${room.cycle} of ${room.cycles}`
  if (room.phase === 'lobby') {
    lines.push(room.startsOnJoin ? 'The first focus starts as soon as someone opens the link.' : 'Waiting for the host to start.')
  }
  if (room.phase === 'focus') lines.push(room.paused ? `Focus ${where}, paused with ${left} left.` : `Focus ${where}, ${left} left.`)
  if (room.phase === 'break') lines.push(room.paused ? `Break after focus ${where}, paused with ${left} left.` : `Break after focus ${where}, ${left} left.`)
  if (room.phase === 'ended') lines.push('The session has ended.')
  if (room.goal) lines.push(`Goal: ${room.goal}`)
  const names = room.people.map((person) => {
    const tags = [person.host ? 'host' : '', person.online ? '' : 'away'].filter(Boolean)
    return tags.length > 0 ? `${person.name} (${tags.join(', ')})` : person.name
  })
  lines.push(names.length > 0 ? `People (${names.length} of ${room.capacity}): ${names.join(', ')}.` : 'Nobody is in the room yet.')
  lines.push(`Basket: ${room.basket} ${room.basket === 1 ? 'tomato' : 'tomatoes'}.`)
  return lines.join('\n')
}

function buildServer(env: Env, request: Request): McpServer {
  const origin = publicOrigin(env)
  const server = new McpServer(
    {
      name: 'pairmodoro',
      title: 'Pairmodoro',
      version: '1.0.0',
      websiteUrl: origin,
      icons: [{ src: `${origin}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] }],
    },
    { instructions: INSTRUCTIONS },
  )

  server.registerTool(
    'create_room',
    {
      title: 'Create a focus room',
      description:
        `Create a Pairmodoro room, a shared pomodoro timer for 2 to ${MAX_MEMBERS} people, and get its link to share. ` +
        'Nobody joins through this tool: people open the link in a browser, and the first one to open it becomes the host and starts the session, ' +
        'or, with startOnJoin, the first focus starts as soon as that person opens the link. ' +
        `Rooms close after ${TTL_DAYS} days with nobody in them.`,
      inputSchema: createInput,
      outputSchema: createOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ session, language, goal, startOnJoin }) => {
      // Chave própria, separada da do site: um assistente que roda num servidor divide o IP com muita gente.
      const { success } = await env.CREATE_LIMITER.limit({ key: `mcp:${clientKey(request)}` })
      if (!success) {
        audit('rate_limited', { route: 'mcp_create' })
        return problem('Too many rooms were created from this address. Try again in a minute.')
      }
      for (const { slug, name } of roomCandidates(language)) {
        const created = await env.ROOMS.getByName(slug).create({
          slug,
          name,
          rhythm: session,
          goal,
          ownerKey: orphanKey(),
          source: 'mcp',
          metricKey: 'mcp',
          ...(startOnJoin ? { startOnJoin: true } : {}),
        })
        if (!created) continue
        const output = {
          link: `${origin}/r/${slug}`,
          name,
          session,
          focusMinutes: Math.round(RHYTHMS[session].focusMs / MINUTE),
          cycles: RHYTHMS[session].cycles,
          startOnJoin,
        }
        const start = startOnJoin
          ? 'The first focus starts as soon as the first person opens it, and whoever comes later joins the running clock.'
          : 'The first person to open it becomes the host and starts the session.'
        const text = `Created room ${name}: ${output.link} (${session} session: ${describeSession(session)}). Share the link. ${start}`
        return { content: [{ type: 'text', text }], structuredContent: output }
      }
      return problem('Could not create a room right now. Try again in a moment.')
    },
  )

  server.registerTool(
    'get_room',
    {
      title: 'Check a room',
      description:
        'Show how a Pairmodoro room is doing, from its link or code: the phase (waiting to start, focus, break or ended), the time left, ' +
        "the current focus, who is in, and the tomatoes in the room's basket. Only what anyone with the link can already see: tasks and chat are never shown.",
      inputSchema: roomInput,
      outputSchema: roomOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ room }) => {
      const slug = roomSlug(room)
      if (!slug) return problem('That does not look like a Pairmodoro room link or code.')
      const preview = await env.ROOMS.getByName(slug).preview()
      if (!preview) return problem(`No open room with this link or code. Rooms close after ${TTL_DAYS} days with nobody in them.`)
      const output = roomSummary(preview, `${origin}/r/${slug}`)
      return { content: [{ type: 'text', text: describeRoom(output) }], structuredContent: output }
    },
  )

  return server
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
  const handler = createMcpHandler(() => buildServer(env, request), {
    maxRequestBodySize: MAX_BODY_BYTES,
    // Só o tipo do erro: a mensagem pode trazer o que a pessoa mandou, como o link de uma sala.
    onerror: (error) => console.warn(JSON.stringify({ mcp: 'error', name: error.name })),
  })
  return withApiHeaders(await handler.fetch(request))
}
