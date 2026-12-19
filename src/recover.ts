/**
 * Logo depois de uma publicação, quem já estava com o site aberto, ou caiu num servidor que
 * ainda não recebeu a versão nova, pode pedir um estilo ou um pedaço de código que não existe
 * mais. Sem eles a página aparece crua ou uma parte para de funcionar. Recarrega uma vez, e a
 * versão nova vem inteira; se a recarga não resolver, não insiste.
 */
const KEY = 'pairmodoro:recovered-at'
/** Duas recargas dentro deste intervalo seriam um laço: a segunda não acontece. */
const WINDOW_MS = 60_000
/** Quanto esperar pelo estilo que ainda está chegando antes de dar como perdido. */
const STYLE_WAIT_MS = 3000

export function reloadOnce(reload: () => void = () => location.reload(), now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (now - last < WINDOW_MS) return false
    sessionStorage.setItem(KEY, String(now))
  } catch {
    // Sem armazenamento não dá para saber se já recarregou: melhor não arriscar um laço.
    return false
  }
  reload()
  return true
}

/** Variável que src/index.css define na raiz: se ela não existe, o estilo não chegou. */
export const STYLE_MARKER = '--pairmodoro-css'

/**
 * O estilo chegou de verdade. Não basta a folha existir: num 404, ou numa resposta que não
 * é CSS, o Chrome cria a folha mesmo assim, vazia e sem deixar ler as regras.
 */
function styled(): boolean {
  return getComputedStyle(document.documentElement).getPropertyValue(STYLE_MARKER).trim() !== ''
}

/** Começa a vigiar. Devolve a função que para de vigiar. */
export function watchStaleAssets(reload?: () => void): () => void {
  // Pedaço de código carregado sob demanda (como a barra da demonstração) que sumiu.
  const onPreloadError = (event: Event) => {
    if (reloadOnce(reload)) event.preventDefault()
  }
  window.addEventListener('vite:preloadError', onPreloadError)
  const stop = () => window.removeEventListener('vite:preloadError', onPreloadError)

  // Em desenvolvimento o estilo vem pelo script, sem <link>. Na versão publicada, o script
  // só roda depois de o estilo carregar ou falhar; a espera cobre o caso de ainda estar chegando.
  const link = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')
  if (!link || styled()) return stop
  const timer = setTimeout(() => {
    if (!styled()) reloadOnce(reload)
  }, STYLE_WAIT_MS)
  link.addEventListener(
    'error',
    () => {
      clearTimeout(timer)
      reloadOnce(reload)
    },
    { once: true },
  )
  return () => {
    stop()
    clearTimeout(timer)
  }
}
