// Service worker mínimo do Pairmodoro. Ele existe para os avisos de fim de foco e de pausa
// funcionarem também no Android, para os avisos que o servidor manda com a página fechada
// (push) e para o site poder ser instalado como app. Não guarda o site: só abre as páginas e,
// se a internet cair, mostra a página "Sem conexão" em vez da tela de erro do navegador.
// A única coisa que ele guarda são as duas fontes do app, que o navegador já baixa de todo
// jeito, para essa página sair com a mesma letra do site. API, WebSocket e o resto passam
// direto, sem ele.

const FONT_CACHE = 'pairmodoro-fontes-v1'
/** Arquivos de fonte que a página "Sem conexão" usa, pelo começo do nome que o build gera. */
const FONTS = ['bricolage-grotesque-latin-opsz-normal', 'manrope-latin-wght-normal']

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) =>
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      // A página começa a vir da rede enquanto o service worker acorda, sem esperar por ele.
      self.registration.navigationPreload ? self.registration.navigationPreload.enable() : undefined,
      // Caches de versões antigas deste arquivo, se um dia houver.
      caches
        .keys()
        .then((names) => Promise.all(names.filter((name) => name !== FONT_CACHE).map((name) => caches.delete(name)))),
    ]),
  ),
)

/** De qual das duas fontes é este arquivo, ou `undefined` se não for nenhuma delas. */
function fontOf(pathname) {
  if (!pathname.startsWith('/assets/') || !pathname.endsWith('.woff2')) return undefined
  const file = pathname.slice('/assets/'.length)
  return FONTS.find((family) => file.startsWith(family + '-'))
}

/** Fonte do cache ou da rede. A cada build o nome muda: fica só o arquivo mais novo de cada fonte. */
async function cachedFont(request, family) {
  const cache = await caches.open(FONT_CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response.ok) {
    const old = (await cache.keys()).filter((key) => fontOf(new URL(key.url).pathname) === family)
    await Promise.all(old.map((key) => cache.delete(key)))
    await cache.put(request, response.clone())
  }
  return response
}

/** As fontes guardadas, em @font-face. Sem elas, a página usa a fonte do sistema. */
async function fontFaces() {
  try {
    const cache = await caches.open(FONT_CACHE)
    const paths = (await cache.keys()).map((key) => new URL(key.url).pathname)
    const url = (family) => paths.find((path) => fontOf(path) === family)
    const faces = [
      ['Bricolage', url(FONTS[0])],
      ['Manrope', url(FONTS[1])],
    ]
    return faces
      .filter(([, path]) => path)
      .map(
        ([name, path]) =>
          `@font-face { font-family: '${name}'; src: url('${path}') format('woff2'); font-weight: 200 800; font-display: swap }`,
      )
      .join('\n')
  } catch {
    return ''
  }
}

/** Textos da página "Sem conexão", nos idiomas do site. O português vai no HTML; o script troca. */
const OFFLINE_TEXTS = {
  'pt-BR': {
    title: 'Sem conexão',
    body: 'O relógio do grupo precisa de internet. Quando a conexão voltar, esta página recarrega sozinha.',
    retry: 'Tentar de novo',
    waiting: 'Esperando a internet voltar',
  },
  en: {
    title: 'No connection',
    body: 'The group clock needs the internet. When the connection is back, this page reloads on its own.',
    retry: 'Try again',
    waiting: 'Waiting for the internet to come back',
  },
  es: {
    title: 'Sin conexión',
    body: 'El reloj del grupo necesita internet. Cuando vuelva la conexión, esta página se recarga sola.',
    retry: 'Intentar de nuevo',
    waiting: 'Esperando a que vuelva internet',
  },
}

/** O tomate do logo (caixa de 120) e uma das folhas. Iguais aos de src/design/Logo.tsx. */
const TOMATO = 'M60 41C83 35 106 46 106 72C106 97 87 110 60 110C33 110 14 97 14 72C14 46 37 35 60 41Z'
const LEAF = 'M0 0C8 -8.5 21 -8.5 29 0C21 8.5 8 8.5 0 0Z'
const LOGO_LEAVES = [
  [-150, 0.9],
  [-30, 0.9],
  [165, 1.05],
  [15, 1.05],
]
/** O ícone "wi-fi cortado" do Lucide (licença ISC), o mesmo pacote de ícones do app. */
const WIFI_OFF = [
  'M12 20h.01',
  'M8.5 16.429a5 5 0 0 1 7 0',
  'M5 12.859a10 10 0 0 1 5.17-2.69',
  'M19 12.859a10 10 0 0 0-2.007-1.523',
  'M2 8.82a15 15 0 0 1 4.177-2.643',
  'M22 8.82a15 15 0 0 0-11.288-3.764',
  'm2 2 20 20',
]

function offlineHtml(nonce, faces) {
  const pt = OFFLINE_TEXTS['pt-BR']
  const leaves = LOGO_LEAVES.map(
    ([rotate, scale]) => `<path d="${LEAF}" transform="translate(60 45) rotate(${rotate}) scale(${scale})"/>`,
  ).join('')
  const pair = [33.5, 86.5]
    .map((x) => `<path class="fruit" d="${TOMATO}" transform="translate(${x} 73) scale(0.565) translate(-60 -75)"/>`)
    .join('')
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${pt.title} | Pairmodoro</title>
<style nonce="${nonce}">
${faces}
:root { --bg: #fbf9f8; --ink: #1b1c1b; --soft: #5c403a; --mute: #80625c; --tomato: #f4442e; --strong: #d8341f;
  --leaf: #2e7d32; --halo: #fff1ee; --halo-line: #ffdad3; --badge: #ffffff; color-scheme: light }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) { --bg: #1a1210; --ink: #f7edea; --soft: #cdb5af; --mute: #b39a94;
    --leaf: #3a8f3e; --halo: #3a1d18; --halo-line: #5a2620; --badge: #251a17; color-scheme: dark }
}
:root[data-theme='dark'] { --bg: #1a1210; --ink: #f7edea; --soft: #cdb5af; --mute: #b39a94;
  --leaf: #3a8f3e; --halo: #3a1d18; --halo-line: #5a2620; --badge: #251a17; color-scheme: dark }
* { box-sizing: border-box }
body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 32px 24px;
  background: var(--bg); color: var(--ink); text-align: center;
  font: 16px/1.55 'Manrope', ui-sans-serif, system-ui, sans-serif; -webkit-font-smoothing: antialiased }
main { width: 100%; max-width: 340px; display: flex; flex-direction: column; align-items: center }
.display { font-family: 'Bricolage', 'Manrope', ui-sans-serif, system-ui, sans-serif; font-weight: 800; letter-spacing: -0.02em }
.logo { display: inline-flex; align-items: center; gap: 8px; font-size: 22px; line-height: 1 }
.logo svg { width: 37px; height: 24px; overflow: visible }
.logo .modoro, .fruit { color: var(--tomato); fill: var(--tomato) }
.sprout { fill: var(--leaf) }
.art { position: relative; margin-top: 48px; width: 136px; height: 136px; border-radius: 50%;
  background: var(--halo); border: 2px solid var(--halo-line); display: grid; place-items: center }
.art > svg { width: 84px; height: 78px }
.badge { position: absolute; right: -2px; bottom: 6px; width: 46px; height: 46px; border-radius: 50%;
  background: var(--badge); border: 2px solid var(--halo-line); display: grid; place-items: center }
.badge svg { width: 22px; height: 22px; fill: none; stroke: var(--tomato); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round }
h1 { margin: 32px 0 0; font-size: 32px; line-height: 1.1 }
p { margin: 12px 0 0; color: var(--soft) }
button { margin-top: 32px; width: 100%; min-height: 54px; border: 0; border-radius: 14px; background: var(--strong);
  color: #fff; font: inherit; font-weight: 800; font-size: 17px; cursor: pointer;
  box-shadow: 0 10px 24px -12px rgba(216, 52, 31, 0.7) }
button:focus-visible { outline: 3px solid var(--tomato); outline-offset: 3px }
button:active { transform: translateY(1px) }
.waiting { display: inline-flex; align-items: center; gap: 8px; margin-top: 20px; font-size: 14px; color: var(--mute) }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--tomato); animation: pulse 1.6s ease-in-out infinite }
@keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1) } 50% { opacity: 0.35; transform: scale(0.75) } }
@media (prefers-reduced-motion: reduce) { .dot { animation: none } }
</style>
</head>
<body>
<main>
  <span class="logo display" role="img" aria-label="Pairmodoro">
    <svg viewBox="6 24 108 70" aria-hidden="true">${pair}<g class="sprout"><rect x="57.4" y="26" width="5.2" height="20" rx="2.6"/>${leaves}</g></svg>
    <span aria-hidden="true">Pair<span class="modoro">modoro</span></span>
  </span>
  <div class="art" aria-hidden="true">
    <svg viewBox="10 22 100 92"><path class="fruit" d="${TOMATO}"/><g class="sprout"><rect x="57.4" y="28" width="5.2" height="16" rx="2.6"/><path d="${LEAF}" transform="translate(60 43) rotate(-155) scale(1.05)"/><path d="${LEAF}" transform="translate(60 43) rotate(-25) scale(1.05)"/></g></svg>
    <span class="badge"><svg viewBox="0 0 24 24">${WIFI_OFF.map((d) => `<path d="${d}"/>`).join('')}</svg></span>
  </div>
  <h1 class="display" data-text="title">${pt.title}</h1>
  <p data-text="body">${pt.body}</p>
  <button type="button" id="retry" data-text="retry">${pt.retry}</button>
  <span class="waiting" role="status"><span class="dot" aria-hidden="true"></span><span data-text="waiting">${pt.waiting}</span></span>
</main>
<script nonce="${nonce}">
(function () {
  var TEXTS = ${JSON.stringify(OFFLINE_TEXTS)}
  var root = document.documentElement
  function stored(key) {
    try { return localStorage.getItem(key) } catch (error) { return null }
  }
  // O idioma e o tema que a pessoa escolheu no site; sem escolha, os do aparelho.
  var locale = stored('pairmodoro:locale')
  if (!TEXTS[locale]) {
    locale = 'en'
    var languages = navigator.languages || [navigator.language || '']
    for (var i = 0; i < languages.length; i += 1) {
      var code = String(languages[i]).toLowerCase()
      if (code.indexOf('pt') === 0) { locale = 'pt-BR'; break }
      if (code.indexOf('es') === 0) { locale = 'es'; break }
      if (code.indexOf('en') === 0) { locale = 'en'; break }
    }
  }
  var theme = stored('pairmodoro:theme')
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme
  var text = TEXTS[locale]
  root.lang = locale
  document.title = text.title + ' | Pairmodoro'
  document.querySelectorAll('[data-text]').forEach(function (element) {
    element.textContent = text[element.getAttribute('data-text')]
  })

  // Volta sozinha: quando o aparelho avisa que a rede voltou e, por garantia, quando o site
  // responde de novo. A pergunta vai a um arquivo estático, que não conta na cota do servidor.
  var reload = function () { location.reload() }
  document.getElementById('retry').addEventListener('click', reload)
  addEventListener('online', reload)
  setInterval(function () {
    if (document.visibilityState !== 'visible') return
    fetch('/robots.txt', { method: 'HEAD', cache: 'no-store' }).then(function (response) {
      if (response.ok) reload()
    }, function () {})
  }, 10000)
})()
</script>
</body>
</html>`
}

async function offlinePage() {
  const nonce = crypto.randomUUID().replace(/-/g, '')
  return new Response(offlineHtml(nonce, await fontFaces()), {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  })
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  const family = url.origin === self.location.origin ? fontOf(url.pathname) : undefined
  if (family) {
    event.respondWith(cachedFont(event.request, family))
    return
  }
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) || (await fetch(event.request))
      } catch {
        return offlinePage()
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

/** A janela já está na página inicial, sem nada aberto que se perca ao trocar de página. */
function onHome(client) {
  const url = new URL(client.url)
  return url.origin === self.location.origin && url.pathname === '/'
}

// Clique no aviso: leva ao endereço dele (a sala, ou a sala do hábito no lembrete). Uma aba que
// já está nele só ganha o foco. Uma aba parada na página inicial vai até lá. As outras ficam
// como estão, porque podem estar no meio de outra sala, e o endereço abre numa janela nova.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const wanted = event.notification.data && event.notification.data.url
  const url = typeof wanted === 'string' && wanted.startsWith(self.location.origin + '/') ? wanted : null
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      if (!url) return windows[0] ? windows[0].focus() : undefined
      const same = windows.find((client) => client.url === url)
      if (same) return same.focus()
      const home = windows.find(onHome)
      if (home && typeof home.navigate === 'function') {
        try {
          const moved = await home.navigate(url)
          if (moved) return moved.focus()
        } catch {
          // Aba que este service worker não controla não aceita a troca: abre outra.
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
