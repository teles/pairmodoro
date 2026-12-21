import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const SOURCE = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8')
const ORIGIN = 'https://pairmodoro.com'
const BRICOLAGE = `${ORIGIN}/assets/bricolage-grotesque-latin-opsz-normal-X4zQ_P2z.woff2`

type FakeRequest = { url: string; mode: string }
type Listener = (event: unknown) => void

/** Roda o service worker de verdade num contexto à parte, com cache e rede de mentira. */
function loadWorker(network: (request: FakeRequest) => Promise<Response>, clients: object = {}) {
  const listeners: Record<string, Listener> = {}
  const store = new Map<string, Response>()
  const cache = {
    match: async (request: FakeRequest) => store.get(request.url)?.clone(),
    put: async (request: FakeRequest, response: Response) => void store.set(request.url, response),
    keys: async () => [...store.keys()].map((url) => ({ url })),
    delete: async (request: { url: string }) => store.delete(request.url),
  }
  const fetch = vi.fn(network)
  runInNewContext(SOURCE, {
    self: {
      addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
      location: new URL(ORIGIN),
      registration: {},
      clients,
    },
    caches: { open: async () => cache, keys: async () => [], delete: async () => true },
    fetch,
    crypto,
    Response,
    URL,
  })

  /** Manda um pedido ao service worker; `undefined` quando ele deixa passar direto. */
  const request = (url: string, mode = 'cors'): Promise<Response> | undefined => {
    let answer: Promise<Response> | undefined
    listeners.fetch({
      request: { url, mode },
      preloadResponse: Promise.resolve(undefined),
      respondWith: (response: Promise<Response>) => (answer = response),
    })
    return answer
  }
  return { request, fetch, store, listeners }
}

const offline = () => Promise.reject(new TypeError('Failed to fetch'))
const nonceOf = (csp: string, kind: string) => csp.match(new RegExp(`${kind}-src 'nonce-([0-9a-f]+)'`))?.[1]

describe('service worker', () => {
  it('sem internet, a navegação recebe a página "Sem conexão" com script e estilo só pelo nonce', async () => {
    const { request } = loadWorker(offline)
    const response = await request(`${ORIGIN}/r/lontra-calma-k7m2xq`, 'navigate')!
    expect(response.status).toBe(503)
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    const csp = response.headers.get('Content-Security-Policy') ?? ''
    const nonce = nonceOf(csp, 'script')
    expect(nonce).toMatch(/^[0-9a-f]{32}$/)
    expect(nonceOf(csp, 'style')).toBe(nonce)
    expect(csp).toContain("default-src 'none'")

    const html = await response.text()
    expect(html.match(/<(script|style)\b[^>]*>/g)).toEqual([`<style nonce="${nonce}">`, `<script nonce="${nonce}">`])
    expect(html).toContain('<h1 class="display" data-text="title">Sem conexão</h1>')
    // Sem fonte guardada, a página fica com a do sistema.
    expect(html).not.toContain('@font-face')
  })

  it('com internet, a página vem da rede', async () => {
    const page = new Response('<!doctype html>', { status: 200 })
    const { request } = loadWorker(async () => page)
    expect(await request(`${ORIGIN}/`, 'navigate')).toBe(page)
  })

  it('guarda as fontes do app, fica só com a mais nova e põe na página "Sem conexão"', async () => {
    const { request, fetch, store } = loadWorker(async () => new Response('fonte', { status: 200 }))
    await request(BRICOLAGE)
    await request(BRICOLAGE)
    expect(fetch).toHaveBeenCalledTimes(1)

    const newer = `${ORIGIN}/assets/bricolage-grotesque-latin-opsz-normal-N3wH4sh0.woff2`
    await request(newer)
    expect([...store.keys()]).toEqual([newer])

    fetch.mockImplementation(offline)
    const html = await (await request(`${ORIGIN}/`, 'navigate')!).text()
    expect(html).toContain("font-family: 'Bricolage'; src: url('/assets/bricolage-grotesque-latin-opsz-normal-N3wH4sh0.woff2')")
  })

  it('deixa passar direto o que não é página nem fonte do app', () => {
    const { request } = loadWorker(offline)
    expect(request(`${ORIGIN}/assets/index-B1a2c3.js`)).toBeUndefined()
    expect(request(`${ORIGIN}/assets/manrope-greek-wght-normal-DYTlBpHj.woff2`)).toBeUndefined()
    expect(request(`${ORIGIN}/api/rooms`)).toBeUndefined()
    expect(request(`https://outro.site/assets/manrope-latin-wght-normal-x.woff2`)).toBeUndefined()
  })
})

/** Uma janela do site aberta, que pode ganhar o foco ou trocar de página. */
function fakeWindow(path: string, options: { controlled?: boolean } = {}) {
  const client = {
    url: `${ORIGIN}${path}`,
    focus: vi.fn(async () => client),
    navigate: vi.fn(async (url: string) => {
      if (options.controlled === false) throw new TypeError('not controlled')
      client.url = url
      return client
    }),
  }
  return client
}

/** Clica num aviso com o endereço dado, com estas janelas abertas. Devolve as janelas novas. */
async function clickNotice(url: string | undefined, windows: ReturnType<typeof fakeWindow>[]) {
  const opened: string[] = []
  const clients = {
    matchAll: async () => windows,
    openWindow: vi.fn(async (wanted: string) => void opened.push(wanted)),
  }
  const { listeners } = loadWorker(offline, clients)
  let work: Promise<unknown> = Promise.resolve()
  listeners.notificationclick({
    notification: { close: vi.fn(), data: url ? { url } : undefined },
    waitUntil: (promise: Promise<unknown>) => (work = promise),
  })
  await work
  return opened
}

describe('clique no aviso', () => {
  const HABIT = `${ORIGIN}/h/1b4e28ba-2fa1-11d2-883f-0016d3cca427`

  it('sem nenhuma janela aberta, abre o endereço do aviso', async () => {
    expect(await clickNotice(HABIT, [])).toEqual([HABIT])
  })

  it('leva a janela parada na página inicial até a sala do hábito, em vez de só dar o foco', async () => {
    const home = fakeWindow('/')
    expect(await clickNotice(HABIT, [home])).toEqual([])
    expect(home.navigate).toHaveBeenCalledWith(HABIT)
    expect(home.focus).toHaveBeenCalled()
    expect(home.url).toBe(HABIT)
  })

  it('não tira ninguém de outra sala: abre o endereço numa janela nova', async () => {
    const room = fakeWindow('/r/garca-tranquila-p3n8wd')
    expect(await clickNotice(HABIT, [room])).toEqual([HABIT])
    expect(room.navigate).not.toHaveBeenCalled()
  })

  it('a janela que já está no endereço só ganha o foco', async () => {
    const home = fakeWindow('/')
    const same = fakeWindow('/r/lontra-calma-k7m2xq')
    expect(await clickNotice(`${ORIGIN}/r/lontra-calma-k7m2xq`, [home, same])).toEqual([])
    expect(same.focus).toHaveBeenCalled()
    expect(home.navigate).not.toHaveBeenCalled()
  })

  it('janela que o service worker não controla não troca de página: abre outra', async () => {
    const home = fakeWindow('/', { controlled: false })
    expect(await clickNotice(HABIT, [home])).toEqual([HABIT])
  })

  it('aviso sem endereço do site só dá o foco à janela aberta', async () => {
    const room = fakeWindow('/r/garca-tranquila-p3n8wd')
    expect(await clickNotice('https://outro-site.example/x', [room])).toEqual([])
    expect(room.focus).toHaveBeenCalled()
    expect(room.navigate).not.toHaveBeenCalled()
  })
})

describe('página "Sem conexão"', () => {
  /**
   * Monta a página no documento do teste e roda o script dela, como o navegador faria. O
   * DOMParser não executa scripts: o da página roda à parte, com o relógio de mentira para o
   * teste de conexão não ficar rodando.
   */
  async function render(storage: Record<string, string>, languages = ['en-US']) {
    const { request } = loadWorker(offline)
    const page = new DOMParser().parseFromString(await (await request(`${ORIGIN}/`, 'navigate')!).text(), 'text/html')
    document.documentElement.replaceChildren(...[...page.documentElement.childNodes].map((node) => document.importNode(node, true)))
    document.documentElement.removeAttribute('data-theme')
    localStorage.clear()
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value)
    const spy = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages)
    vi.useFakeTimers()
    try {
      new Function(page.querySelector('script')?.textContent ?? '')()
      return {
        lang: document.documentElement.lang,
        theme: document.documentElement.dataset.theme,
        title: document.title,
        heading: document.querySelector('h1')?.textContent,
        button: document.querySelector('button')?.textContent,
        status: document.querySelector('[role=status]')?.textContent,
      }
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
      spy.mockRestore()
    }
  }

  it('fala o idioma escolhido no site', async () => {
    expect(await render({ 'pairmodoro:locale': 'es' })).toMatchObject({
      lang: 'es',
      title: 'Sin conexión | Pairmodoro',
      heading: 'Sin conexión',
      button: 'Intentar de nuevo',
      status: 'Esperando a que vuelva internet',
    })
  })

  it('sem escolha, segue o idioma do aparelho', async () => {
    expect(await render({}, ['pt-PT', 'en'])).toMatchObject({ lang: 'pt-BR', heading: 'Sem conexão' })
    expect(await render({}, ['fr-FR'])).toMatchObject({ lang: 'en', heading: 'No connection', button: 'Try again' })
  })

  it('usa o tema escolhido no site', async () => {
    expect((await render({ 'pairmodoro:theme': 'dark' })).theme).toBe('dark')
    expect((await render({})).theme).toBeUndefined()
  })
})
