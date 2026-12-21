import { describe, expect, it, vi } from 'vitest'
import { page } from './pages.ts'

function setup() {
  const assets = vi.fn(async (request: Request) => {
    const path = new URL(request.url).pathname
    return path === '/'
      ? new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'" } })
      : new Response('not found', { status: 404 })
  })
  const env = { ASSETS: { fetch: assets } } as unknown as Env
  const get = (path: string, init?: RequestInit) => page(new Request(`https://pairmodoro.com${path}`, init), env, path)
  return { get, assets }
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
