// Service worker mínimo do Pairmodoro. Ele existe para os avisos de fim de foco e de pausa
// funcionarem também no Android, para os avisos que o servidor manda com a página fechada
// (push) e para o site poder ser instalado como app. Não guarda nada em cache: só abre as
// páginas e, se a internet cair, mostra um aviso em vez da tela de erro do navegador.
// Arquivos, API e WebSocket passam direto, sem ele.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) =>
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      // A página começa a vir da rede enquanto o service worker acorda, sem esperar por ele.
      self.registration.navigationPreload ? self.registration.navigationPreload.enable() : undefined,
    ]),
  ),
)

const OFFLINE = `<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sem conexão | Pairmodoro</title>
<style>
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #fbf9f8; color: #1b1c1b;
    font: 16px/1.5 system-ui, sans-serif; text-align: center; padding: 24px; box-sizing: border-box }
  @media (prefers-color-scheme: dark) { body { background: #1a1210; color: #f7edea } }
  h1 { font-style: italic; font-size: 24px; margin: 0 0 8px }
  p { margin: 4px 0; opacity: .8 }
</style>
<h1>Sem conexão</h1>
<p>O Pairmodoro precisa de internet. Abra de novo quando ela voltar.</p>
<p lang="en">No connection. Open Pairmodoro again once you are back online.</p>
<p lang="es">Sin conexión. Abre Pairmodoro de nuevo cuando vuelva internet.</p>
</html>`

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(event.request))
      } catch {
        return new Response(OFFLINE, {
          status: 503,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
          },
        })
      }
    })(),
  )
})

// Aviso que chega do servidor com a página fechada: virada de fase da sala ou lembrete de um
// hábito. O texto vem pronto; o endereço é sempre um caminho do próprio site.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Pairmodoro'
  const body = typeof data.body === 'string' ? data.body : ''
  const path = typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : '/'
  const tag = typeof data.tag === 'string' ? data.tag : 'pairmodoro'
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      tag,
      renotify: true,
      data: { url: new URL(path, self.location.origin).href },
    }),
  )
})

// Clique no aviso: volta para a aba da sala ou, se ela foi fechada, abre de novo.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const wanted = event.notification.data && event.notification.data.url
  const url = typeof wanted === 'string' && wanted.startsWith(self.location.origin + '/') ? wanted : null
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => url && client.url === url) || windows[0]
      if (open) return open.focus()
      if (url) return self.clients.openWindow(url)
      return undefined
    }),
  )
})
