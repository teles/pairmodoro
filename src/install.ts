import { useSyncExternalStore } from 'react'

/**
 * Instalar o Pairmodoro como app. No Android e no Chrome ou Edge do computador, o navegador
 * avisa que dá para instalar (`beforeinstallprompt`) e o nosso botão abre a janela dele. Esse
 * aviso só vem depois de um toque e de 30 segundos no site; até lá, no Android, o botão mostra o
 * caminho pelo menu do navegador ('manual'). No iPhone e no iPad não existe aviso nenhum: o
 * botão mostra os passos do Safari. Aberto como app, a opção some.
 */
export type InstallMode = 'prompt' | 'manual' | 'ios' | 'none'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

/** Chamado uma vez, antes de desenhar o app: o aviso do navegador pode chegar logo no começo. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    // O botão é nosso: sem isto, o Chrome do Android mostra a própria barrinha de instalar.
    event.preventDefault()
    deferred = event as BeforeInstallPromptEvent
    changed()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    changed()
  })
}

function standaloneQuery(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null
}

/** Aberto pelo ícone, como app. */
export function isStandalone(): boolean {
  return Boolean(standaloneQuery()?.matches) || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/** iPhone ou iPad (o iPad se apresenta como Mac, mas tem tela de toque). */
export function isIOS(): boolean {
  const agent = navigator.userAgent
  return /iPad|iPhone|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
}

export function isAndroid(): boolean {
  return /Android/.test(navigator.userAgent)
}

export function installMode(): InstallMode {
  if (installed || isStandalone()) return 'none'
  if (deferred) return 'prompt'
  if (isIOS()) return 'ios'
  if (isAndroid()) return 'manual'
  return 'none'
}

/** Abre a janela de instalação do navegador. O aviso dele só vale uma vez. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred
  if (!event) return false
  deferred = null
  changed()
  await event.prompt()
  return (await event.userChoice).outcome === 'accepted'
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  const query = standaloneQuery()
  query?.addEventListener('change', onChange)
  return () => {
    listeners.delete(onChange)
    query?.removeEventListener('change', onChange)
  }
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, installMode, () => 'none')
}

/** Para os testes: volta ao estado de quem acabou de abrir o site. */
export function resetInstall(): void {
  deferred = null
  installed = false
  changed()
}
