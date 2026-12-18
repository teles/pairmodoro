import { setupWorker } from 'msw/browser'
import { startBots } from './bots'
import { createHandlers } from './handlers'
import { MockRoomHost } from './host'

/** Liga o MSW no navegador: API e WebSocket passam a ser respondidos aqui mesmo. */
export async function enableMocks(): Promise<void> {
  const host = new MockRoomHost()
  host.listen()
  const worker = setupWorker(...createHandlers(host))
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true })
  startBots(host)
}
