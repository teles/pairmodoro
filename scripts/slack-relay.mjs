/**
 * Liga o app do Slack ao servidor local (`pnpm dev:api`) pelo Socket Mode: o Slack entrega
 * comandos e cliques por uma conexão que sai daqui, sem túnel nem endereço público.
 *
 * Cada pedido é repassado às rotas `/api/slack/*` do servidor local, assinado como o Slack
 * assinaria, e a resposta volta ao Slack. Só para desenvolvimento: em produção, o Slack
 * chama as rotas direto pelo HTTPS.
 *
 * Precisa, no `.dev.vars`: SLACK_APP_TOKEN (xapp-, com connections:write) e SLACK_SIGNING_SECRET.
 * Uso: node scripts/slack-relay.mjs
 */
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'

const LOCAL_API = process.env.LOCAL_API ?? 'http://localhost:8787'

function devVars() {
  const vars = {}
  for (const line of readFileSync('.dev.vars', 'utf8').split('\n')) {
    const at = line.indexOf('=')
    if (line.startsWith('#') || at < 1) continue
    vars[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return vars
}

const { SLACK_APP_TOKEN, SLACK_SIGNING_SECRET } = devVars()
if (!SLACK_APP_TOKEN || !SLACK_SIGNING_SECRET) {
  console.error('Faltam SLACK_APP_TOKEN e SLACK_SIGNING_SECRET no .dev.vars.')
  process.exit(1)
}

/** O mesmo formato do HTTP: comando em formulário, interação no campo `payload`. */
function toRequest(envelope) {
  if (envelope.type === 'slash_commands') {
    return { path: '/api/slack/commands', body: new URLSearchParams(envelope.payload).toString() }
  }
  if (envelope.type === 'interactive') {
    return { path: '/api/slack/interactions', body: new URLSearchParams({ payload: JSON.stringify(envelope.payload) }).toString() }
  }
  return null
}

async function forward(request) {
  const timestamp = Math.floor(Date.now() / 1000)
  const signature = `v0=${createHmac('sha256', SLACK_SIGNING_SECRET).update(`v0:${timestamp}:${request.body}`).digest('hex')}`
  const response = await fetch(`${LOCAL_API}${request.path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-slack-request-timestamp': String(timestamp),
      'x-slack-signature': signature,
    },
    body: request.body,
  })
  const text = await response.text()
  let payload
  try {
    payload = text ? JSON.parse(text) : undefined
  } catch {
    payload = undefined
  }
  return { status: response.status, payload }
}

async function connect() {
  const opened = await fetch('https://slack.com/api/apps.connections.open', {
    method: 'POST',
    headers: { authorization: `Bearer ${SLACK_APP_TOKEN}` },
  }).then((response) => response.json())
  if (!opened.ok) throw new Error(`Slack recusou a conexão: ${opened.error}`)

  const socket = new WebSocket(opened.url)
  socket.addEventListener('message', async (event) => {
    const envelope = JSON.parse(String(event.data))
    if (envelope.type === 'hello') return console.log('Conectado ao Slack. Repassando para', LOCAL_API)
    if (envelope.type === 'disconnect') return socket.close()
    if (!envelope.envelope_id) return
    const request = toRequest(envelope)
    if (!request) return socket.send(JSON.stringify({ envelope_id: envelope.envelope_id }))
    try {
      const { status, payload } = await forward(request)
      // Erros do formulário e respostas do comando voltam junto da confirmação.
      const ack = status === 200 && payload && !payload.error ? { envelope_id: envelope.envelope_id, payload } : { envelope_id: envelope.envelope_id }
      socket.send(JSON.stringify(ack))
      console.log(new Date().toISOString(), envelope.type, request.path, status)
    } catch (error) {
      socket.send(JSON.stringify({ envelope_id: envelope.envelope_id }))
      console.error('Servidor local fora do ar?', error instanceof Error ? error.message : error)
    }
  })
  socket.addEventListener('close', () => setTimeout(() => connect().catch(console.error), 1000))
}

connect().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
