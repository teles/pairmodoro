/**
 * Rotas que o Slack chama: o comando `/pairmodoro` e as interações (atalho, envio do
 * formulário e botões). Tudo passa pela assinatura antes de ser lido.
 */
import { isValidSlug, roomCandidates, type NameLocale } from '../../shared/names.ts'
import { MAX_GOAL_LENGTH } from '../../shared/protocol.ts'
import { isRhythmAllowed, parseRhythm } from '../events.ts'
import { audit, fail, readText } from '../http.ts'
import { callSlack, isFromSlack, respond, slackConfig, userLocale, type Fetcher, type SlackConfig } from './api.ts'
import { botToken } from './installations.ts'
import { slackRoom } from './integration.ts'
import { slackText } from './text.ts'
import { CREATE_CALLBACK, NOTIFY_ACTION, SHORTCUT_CALLBACK, escape, newRoomModal } from './views.ts'

export const COMMANDS_PATH = '/api/slack/commands'
export const INTERACTIONS_PATH = '/api/slack/interactions'

/** O envio do formulário é o maior pedido do Slack, com folga. */
const MAX_BODY_BYTES = 64 * 1024

const ok = () => new Response(null, { status: 200 })

function slackJson(body: unknown): Response {
  return Response.json(body, { headers: { 'cache-control': 'no-store' } })
}

/** Chave da dona que ninguém tem: quem entrar primeiro vira admin, como numa sala sem dono. */
function orphanKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Quem fez o pedido e de qual workspace. */
interface Who {
  user: string
  team: string
}

async function openModal(env: Env, who: Who, trigger: string, goal: string, fetcher: Fetcher) {
  const token = await botToken(env, who.team)
  if (!token) {
    console.warn(JSON.stringify({ slack: 'no_token' }))
    return { ok: false, locale: 'pt-BR' as NameLocale }
  }
  const locale = await userLocale(token, who.user, fetcher)
  const view = newRoomModal(locale, { demo: isRhythmAllowed('demo', env), goal })
  const result = await callSlack(token, 'views.open', { trigger_id: trigger, view }, fetcher)
  if (!result.ok) console.warn(JSON.stringify({ slack: 'views_open_failed', error: result.error ?? 'unknown' }))
  return { ok: result.ok, locale }
}

async function command(form: URLSearchParams, env: Env, fetcher: Fetcher): Promise<Response> {
  const trigger = form.get('trigger_id') ?? ''
  const who = { user: form.get('user_id') ?? '', team: form.get('team_id') ?? '' }
  // O texto depois do comando é só a meta. A duração e o canal se escolhem no formulário.
  const goal = (form.get('text') ?? '').slice(0, MAX_GOAL_LENGTH)
  const opened = await openModal(env, who, trigger, goal, fetcher)
  if (opened.ok) return ok()
  return slackJson({ response_type: 'ephemeral', text: slackText(opened.locale).openFailed })
}

interface Payload {
  user?: { id?: string; team_id?: string }
  team?: { id?: string } | null
}

function whoOf(payload: Payload): Who {
  return { user: payload.user?.id ?? '', team: payload.team?.id ?? payload.user?.team_id ?? '' }
}

interface Submission extends Payload {
  view?: {
    callback_id?: string
    private_metadata?: string
    state?: { values?: Record<string, Record<string, Record<string, unknown>>> }
  }
}

function field(submission: Submission, block: string): Record<string, unknown> | undefined {
  return submission.view?.state?.values?.[block]?.value
}

function metadataLocale(raw: unknown): NameLocale {
  try {
    const parsed = JSON.parse(typeof raw === 'string' ? raw : '{}') as { locale?: unknown }
    return parsed.locale === 'pt-BR' || parsed.locale === 'en' || parsed.locale === 'es' ? parsed.locale : 'pt-BR'
  } catch {
    return 'pt-BR'
  }
}

async function submit(submission: Submission, config: SlackConfig, env: Env): Promise<Response> {
  const locale = metadataLocale(submission.view?.private_metadata)
  const t = slackText(locale)
  const errors = (block: string, message: string) => slackJson({ response_action: 'errors', errors: { [block]: message } })

  const rhythm = parseRhythm((field(submission, 'rhythm')?.selected_option as { value?: unknown } | undefined)?.value)
  if (!rhythm || !isRhythmAllowed(rhythm, env)) return errors('rhythm', t.failed)
  const goalValue = field(submission, 'goal')?.value
  const goal = typeof goalValue === 'string' ? goalValue : ''
  const channel = field(submission, 'channel')?.selected_conversation
  if (typeof channel !== 'string' || !/^[CGD][A-Z0-9]{2,30}$/.test(channel)) return errors('channel', t.failed)
  const { user, team } = whoOf(submission)

  const { success } = await env.CREATE_LIMITER.limit({ key: `slack:${team}` })
  if (!success) {
    audit('rate_limited', { route: 'slack_create' })
    return errors('channel', t.tooMany)
  }

  for (const { slug, name } of roomCandidates(locale)) {
    const created = await env.ROOMS.getByName(slug).create({
      slug,
      name,
      rhythm,
      goal,
      ownerKey: orphanKey(),
      source: 'slack',
      locale,
      metricKey: `slack-${team}-${user}`,
    })
    if (!created) continue
    const linked = await slackRoom(env, slug).link({ team, channel, locale, origin: config.origin, createdBy: user })
    if (linked.ok) return ok()
    console.warn(JSON.stringify({ slack: 'post_failed', error: linked.error }))
    const outside = linked.error === 'not_in_channel' || linked.error === 'channel_not_found'
    return errors('channel', outside ? t.notInChannel : t.failed)
  }
  return errors('channel', t.failed)
}

interface Action {
  action_id?: string
  value?: string
}

async function toggleNotify(
  payload: Payload & { actions?: Action[]; response_url?: string },
  env: Env,
  fetcher: Fetcher,
): Promise<Response> {
  const slug = payload.actions?.[0]?.value ?? ''
  const who = whoOf(payload)
  if (!who.user || !isValidSlug(slug)) return ok()
  const token = await botToken(env, who.team)
  const locale = token ? await userLocale(token, who.user, fetcher) : 'pt-BR'
  const t = slackText(locale)
  const result = await slackRoom(env, slug).notify(who.user, locale)
  // O nome da sala pode ter sido escrito por uma pessoa: escapado, não vira menção nem link.
  const room = escape(result.name ?? '')
  const text = result.status === 'on' ? t.notifyOn(room) : result.status === 'off' ? t.notifyOff(room) : t.notifyGone
  await respond(payload.response_url ?? '', { response_type: 'ephemeral', replace_original: false, text }, fetcher)
  return ok()
}

async function interaction(form: URLSearchParams, config: SlackConfig, env: Env, fetcher: Fetcher): Promise<Response> {
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(form.get('payload') ?? '') as Record<string, unknown>
  } catch {
    return fail(400, 'invalid')
  }
  if (payload.type === 'shortcut' && payload.callback_id === SHORTCUT_CALLBACK) {
    await openModal(env, whoOf(payload as Payload), String(payload.trigger_id ?? ''), '', fetcher)
    return ok()
  }
  if (payload.type === 'view_submission' && (payload as Submission).view?.callback_id === CREATE_CALLBACK) {
    return submit(payload as Submission, config, env)
  }
  if (payload.type === 'block_actions') {
    const actions = payload.actions as Action[] | undefined
    if (actions?.[0]?.action_id === NOTIFY_ACTION) return toggleNotify(payload, env, fetcher)
  }
  // O botão "Entrar na sala" é um link, mas o Slack avisa do clique mesmo assim: só confirma.
  return ok()
}

/** Atende as rotas do Slack. `null` quando o caminho não é delas. */
export async function slackRoute(request: Request, env: Env, path: string, fetcher: Fetcher = fetch): Promise<Response | null> {
  if (path !== COMMANDS_PATH && path !== INTERACTIONS_PATH) return null
  const config = slackConfig(env)
  if (!config || request.method !== 'POST') return fail(404, 'not_found')
  const body = await readText(request, MAX_BODY_BYTES)
  if (body === null) return fail(400, 'invalid')
  if (!(await isFromSlack(config.signingSecret, request.headers, body, Date.now()))) {
    audit('slack_bad_signature')
    return fail(401, 'unauthorized')
  }
  const form = new URLSearchParams(body)
  return path === COMMANDS_PATH ? command(form, env, fetcher) : interaction(form, config, env, fetcher)
}

