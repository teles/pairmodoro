/** Conferências feitas na porta da API, antes de qualquer regra da sala. */

/**
 * Pedido disparado por outro site, no navegador de quem o visita. O navegador sempre
 * diz de onde o pedido saiu em `Origin` quando ele pode mudar alguma coisa (POST) ou
 * abrir um WebSocket. Sem `Origin` não há navegador no meio (curl, testes): não há
 * visitante para proteger, e os limites por IP continuam valendo.
 */
export function isFromAnotherSite(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (origin === null) return false
  try {
    return new URL(origin).host !== new URL(request.url).host
  } catch {
    // "null" (página isolada ou arquivo local) e qualquer coisa que não seja um endereço.
    return true
  }
}

/**
 * Quem está pedindo, para os limites de uso. Sem cadastro, o IP é o único sinal que existe.
 * No IPv6 conta o bloco /64: um assinante costuma receber um bloco inteiro, e trocar
 * de endereço dentro dele não pode zerar a contagem.
 */
export function clientKey(request: Request): string {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip
}
