import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { page } from './pages.ts'
import type { RoomCardInfo } from './room.ts'

/** O index.html de verdade: as tags que o Worker troca têm de existir nele. */
const INDEX = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

function setup(options: { html?: string; room?: Partial<RoomCardInfo> | null; limited?: boolean; status?: number } = {}) {
  const assets = vi.fn(async (request: Request) => {
    const path = new URL(request.url).pathname
    if (path !== '/') return new Response('not found', { status: 404 })
    if (options.status === 304) return new Response(null, { status: 304, headers: { ETag: '"index"' } })
    return new Response(options.html ?? '<!doctype html>', {
      headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'", ETag: '"index"' },
    })
  })
  // O que a sala devolve para a prévia do link: nome, meta e idioma (`Room.card`).
  const card = vi.fn(async () => (options.room === undefined || options.room === null ? null : options.room))
  const getByName = vi.fn(() => ({ card }))
  const limit = vi.fn(async () => ({ success: !options.limited }))
  const env = { ASSETS: { fetch: assets }, ROOMS: { getByName }, LOOKUP_LIMITER: { limit } } as unknown as Env
  const get = (path: string, init?: RequestInit) => page(new Request(`https://pairmodoro.com${path}`, init), env, path)
  return { get, assets, card, getByName, limit }
}

/** O conteúdo de uma meta tag na página, achada pelo property ou pelo name. */
function meta(html: string, key: string): string | null {
  const document = new DOMParser().parseFromString(html, 'text/html')
  return document.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content') ?? null
}

describe('páginas fora da API', () => {
  it('arquivo de /assets/ que não existe responde 404 sem cache, nunca a página', async () => {
    const { get, assets } = setup()
    const response = await get('/assets/index-antigo.css', { headers: { 'Sec-Fetch-Dest': 'style' } })
    expect(response.status).toBe(404)
    expect(response.headers.get('Content-Type')).toContain('text/plain')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(assets).not.toHaveBeenCalled()
  })

  it('/.well-known/ sem arquivo responde 404: clientes MCP procuram ali se o servidor pede login', async () => {
    const { get, assets } = setup()
    for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource/mcp']) {
      const response = await get(path)
      expect(response.status).toBe(404)
      expect(response.headers.get('Content-Type')).toContain('text/plain')
    }
    expect(assets).not.toHaveBeenCalled()
  })

  it('a página de uma sala recebe o index.html, fora da busca', async () => {
    const { get } = setup()
    const response = await get('/r/lontra-calma-k7m2xq')
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('<!doctype html>')
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
    expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'none'")
  })

  it('/new recebe a página, fora da busca: abrir esse endereço cria uma sala', async () => {
    const { get } = setup()
    const response = await get('/new')
    expect(response.status).toBe(200)
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
  })

  it('/h/ (o clique no lembrete de um hábito) recebe a página, fora da busca', async () => {
    const { get } = setup()
    const response = await get('/h/1b4e28ba-2fa1-11d2-883f-0016d3cca427')
    expect(response.status).toBe(200)
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
  })

  it('endereço desconhecido também recebe a página, que mostra o "não encontrado"', async () => {
    const { get, assets } = setup()
    const response = await get('/qualquer-coisa', { method: 'HEAD' })
    expect(response.status).toBe(200)
    expect(response.headers.get('X-Robots-Tag')).toBeNull()
    expect(assets.mock.calls[0][0].method).toBe('HEAD')
  })
})

describe('prévia do link de uma sala', () => {
  const LONTRA = { name: 'Lontra Calma', goal: 'Leitura' }

  it('troca o cartão do site pelo da sala, no idioma em que ela foi criada', async () => {
    const { get, getByName } = setup({ html: INDEX, room: LONTRA })
    const response = await get('/r/lontra-calma-k7m2xq')
    const html = await response.text()
    expect(getByName).toHaveBeenCalledWith('lontra-calma-k7m2xq')
    expect(new DOMParser().parseFromString(html, 'text/html').title).toBe('Lontra Calma | Pairmodoro')
    expect(meta(html, 'og:title')).toBe('Sala Lontra Calma · Pairmodoro')
    expect(meta(html, 'og:description')).toBe('Meta: Leitura. Entre pelo link, escolha um apelido e foquem juntos no mesmo relógio.')
    expect(meta(html, 'description')).toBe(meta(html, 'og:description'))
    expect(meta(html, 'og:image')).toBe('https://pairmodoro.com/og-room-pt-BR.png')
    expect(meta(html, 'og:image:alt')).toContain('Convite')
    expect(meta(html, 'og:locale')).toBe('pt_BR')
    // O resto da página fica igual: scripts, estilos e as outras tags.
    expect(html.length).toBeGreaterThan(INDEX.length - 400)
    expect(meta(html, 'og:image:width')).toBe('1200')
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
    expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'none'")
    // A página agora é desta sala: a marca do arquivo genérico não pode ser reaproveitada.
    expect(response.headers.get('ETag')).toBeNull()
  })

  it('sala em inglês, sem meta: o convite em inglês', async () => {
    const { get } = setup({ html: INDEX, room: { name: 'Calm Otter', goal: '' } })
    const html = await (await get('/r/calm-otter-k7m2xq')).text()
    expect(meta(html, 'og:title')).toBe('Calm Otter room · Pairmodoro')
    expect(meta(html, 'og:description')).toBe('Open the link, pick a nickname and focus together on the same clock. No sign-up.')
    expect(meta(html, 'og:image')).toBe('https://pairmodoro.com/og-room-en.png')
    expect(meta(html, 'og:locale')).toBe('en_US')
  })

  it('sala em espanhol: o convite em espanhol', async () => {
    const { get } = setup({ html: INDEX, room: { name: 'Nutria Calma', goal: 'Tesis.' } })
    const html = await (await get('/r/nutria-calma-k7m2xq')).text()
    expect(meta(html, 'og:title')).toBe('Sala Nutria Calma · Pairmodoro')
    // A meta que já termina em ponto não ganha outro.
    expect(meta(html, 'og:description')).toBe('Meta: Tesis. Entra con el enlace, elige un apodo y concéntrense juntos con el mismo reloj.')
    expect(meta(html, 'og:image')).toBe('https://pairmodoro.com/og-room-es.png')
  })

  it('sala com nome escolhido: o convite sai no idioma de quem criou', async () => {
    const { get } = setup({ html: INDEX, room: { name: 'Design team', goal: '', locale: 'en' } })
    const html = await (await get('/r/design-team-k7m2xq')).text()
    expect(meta(html, 'og:title')).toBe('Design team room · Pairmodoro')
    expect(meta(html, 'og:image')).toBe('https://pairmodoro.com/og-room-en.png')
    expect(meta(html, 'og:locale')).toBe('en_US')
  })

  it('o idioma guardado vale mais que o do nome: sala renomeada continua no idioma de quem criou', async () => {
    const { get } = setup({ html: INDEX, room: { name: 'Calm Otter', goal: '', locale: 'es' } })
    const html = await (await get('/r/nutria-calma-k7m2xq')).text()
    expect(meta(html, 'og:title')).toBe('Sala Calm Otter · Pairmodoro')
    expect(meta(html, 'og:locale')).toBe('es_ES')
  })

  it('sala antiga renomeada, sem idioma guardado: o convite cai no português', async () => {
    const { get } = setup({ html: INDEX, room: { name: 'Time de design', goal: '', locale: null } })
    const html = await (await get('/r/lontra-calma-k7m2xq')).text()
    expect(meta(html, 'og:title')).toBe('Sala Time de design · Pairmodoro')
    expect(meta(html, 'og:locale')).toBe('pt_BR')
  })

  it('o nome escrito pela pessoa entra como texto, nunca como HTML', async () => {
    const { get } = setup({ html: INDEX, room: { name: '</title><script>alert(1)</script>', goal: '', locale: 'pt-BR' } })
    const html = await (await get('/r/lontra-calma-k7m2xq')).text()
    expect(html).not.toContain('<script>alert')
    expect(meta(html, 'og:title')).toBe('Sala </title><script>alert(1)</script> · Pairmodoro')
  })

  it('a meta escrita pela pessoa entra como texto, nunca como HTML', async () => {
    const { get } = setup({ html: INDEX, room: { name: 'Lontra Calma', goal: '"><script>alert(1)</script> & cia' } })
    const html = await (await get('/r/lontra-calma-k7m2xq')).text()
    expect(html).not.toContain('<script>alert')
    expect(meta(html, 'og:description')).toBe('Meta: "><script>alert(1)</script> & cia. Entre pelo link, escolha um apelido e foquem juntos no mesmo relógio.')
  })

  it('sala que não existe (ou expirou) fica com o cartão do site', async () => {
    const { get } = setup({ html: INDEX, room: null })
    const response = await get('/r/lontra-calma-k7m2xq')
    expect(await response.text()).toBe(INDEX)
    expect(response.headers.get('ETag')).toBe('"index"')
  })

  it('com o limite de consultas estourado, nem procura a sala', async () => {
    const { get, card } = setup({ html: INDEX, room: LONTRA, limited: true })
    expect(await (await get('/r/lontra-calma-k7m2xq')).text()).toBe(INDEX)
    expect(card).not.toHaveBeenCalled()
  })

  it('endereço que não pode ser sala, HEAD e resposta 304 não acordam objeto nenhum', async () => {
    const { get, limit, getByName } = setup({ html: INDEX, room: LONTRA })
    await get('/r/qualquer-coisa')
    await get('/r/lontra-calma-k7m2xq/extra')
    await get('/r/lontra-calma-k7m2xq', { method: 'HEAD' })
    const cached = setup({ room: LONTRA, status: 304 })
    expect((await cached.get('/r/lontra-calma-k7m2xq')).status).toBe(304)
    expect(limit).not.toHaveBeenCalled()
    expect(getByName).not.toHaveBeenCalled()
    expect(cached.getByName).not.toHaveBeenCalled()
  })

  it('erro ao consultar a sala não derruba a página', async () => {
    const { get, card } = setup({ html: INDEX, room: LONTRA })
    card.mockRejectedValueOnce(new Error('objeto fora do ar'))
    const response = await get('/r/lontra-calma-k7m2xq')
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(INDEX)
  })
})
