/**
 * O que não é arquivo nem API. Um arquivo de /assets/ que não existe (de uma versão anterior,
 * ou que ainda não chegou a este servidor logo depois de publicar) responde 404 sem cache:
 * devolver a página no lugar faria o navegador recusar o estilo ou o script, e a página
 * apareceria crua. O resto são rotas do React (/r/lontra-calma, /new) e recebem o index.html.
 */
export async function page(request: Request, env: Env, path: string): Promise<Response> {
  if (path.startsWith('/assets/')) {
    return new Response('not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  }
  const index = new Request(new URL('/', request.url), { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers: request.headers })
  const response = await env.ASSETS.fetch(index)
  // /new cria uma sala ao abrir: buscador nenhum deve seguir nem guardar esse endereço.
  if (!path.startsWith('/r/') && path !== '/new') return response
  // As regras de public/_headers seguem o endereço pedido aos arquivos ("/"): a de /r/* vem daqui.
  const room = new Response(response.body, response)
  room.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return room
}
