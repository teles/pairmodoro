import { isValidSlug } from '../shared/names.ts'
import { clientKey } from './guard.ts'
import { roomCard, withRoomCard, type RoomCard } from './room-card.ts'

const ROOM_PAGE = /^\/r\/([^/]+)\/?$/

/**
 * O que não é arquivo nem API. Um arquivo de /assets/ que não existe (de uma versão anterior,
 * ou que ainda não chegou a este servidor logo depois de publicar) responde 404 sem cache:
 * devolver a página no lugar faria o navegador recusar o estilo ou o script, e a página
 * apareceria crua. Em /.well-known/, quem pergunta é programa (clientes MCP procuram ali se há
 * login): sem arquivo, a resposta certa é 404, não a página. O resto são rotas do React
 * (/r/lontra-calma, /new) e recebem o index.html. No link de uma sala, o index.html sai com a
 * prévia do link daquela sala (`room-card.ts`).
 */
export async function page(request: Request, env: Env, path: string): Promise<Response> {
  if (path.startsWith('/assets/') || path.startsWith('/.well-known/')) {
    return new Response('not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  }
  const index = new Request(new URL('/', request.url), { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers: request.headers })
  const response = await env.ASSETS.fetch(index)
  // /new e /h/ (o clique no lembrete de um hábito) criam uma sala ao abrir: buscador nenhum deve
  // seguir nem guardar esses endereços.
  if (!path.startsWith('/r/') && !path.startsWith('/h/') && path !== '/new') return response
  const card = response.status === 200 && request.method === 'GET' ? await findRoomCard(request, env, path) : null
  // As regras de public/_headers seguem o endereço pedido aos arquivos ("/"): a de /r/* vem daqui.
  const room = new Response(card ? withRoomCard(await response.text(), card) : response.body, response)
  room.headers.set('X-Robots-Tag', 'noindex, nofollow')
  if (card) {
    // A página agora é desta sala: a marca do arquivo genérico não vale para ela.
    for (const header of ['Content-Length', 'ETag', 'Last-Modified']) room.headers.delete(header)
  }
  return room
}

/**
 * O cartão da prévia para o link de uma sala que existe. Sem a sala, com o limite de consultas
 * estourado ou com qualquer erro, fica o cartão genérico: a página nunca falha por causa dele.
 */
async function findRoomCard(request: Request, env: Env, path: string): Promise<RoomCard | null> {
  const slug = ROOM_PAGE.exec(path)?.[1]
  if (!slug || !isValidSlug(slug)) return null
  try {
    // A mesma conta da prévia da sala na API: quem sai testando endereços para no mesmo limite.
    const { success } = await env.LOOKUP_LIMITER.limit({ key: clientKey(request) })
    if (!success) return null
    const preview = await env.ROOMS.getByName(slug).preview()
    return preview ? roomCard(preview) : null
  } catch {
    return null
  }
}
