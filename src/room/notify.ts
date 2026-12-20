/**
 * Avisos do navegador no fim do foco e da pausa. Só aparecem quando a aba não está
 * à vista: com a aba na frente, a tela e o som já bastam.
 *
 * Funciona com a aba aberta em segundo plano. Com a aba fechada, quem avisa é o
 * servidor, por push (`src/room/push.ts`), quando ele tem as chaves para isso. No
 * iPhone, só com o site adicionado à tela de início.
 */

const STORAGE = 'pairmodoro:notify'

export type NotifyStatus = 'unsupported' | 'denied' | 'off' | 'on'

function supported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function notifyStatus(): NotifyStatus {
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return Notification.permission === 'granted' && localStorage.getItem(STORAGE) === 'on' ? 'on' : 'off'
}

/** Pede a permissão (só funciona depois de um clique) e liga os avisos. */
export async function enableNotify(): Promise<NotifyStatus> {
  if (!supported()) return 'unsupported'
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  localStorage.setItem(STORAGE, 'on')
  void registration()
  return 'on'
}

export function disableNotify(): NotifyStatus {
  localStorage.setItem(STORAGE, 'off')
  return notifyStatus()
}

let pending: Promise<ServiceWorkerRegistration | undefined> | null = null

/**
 * O Chrome do Android não aceita `new Notification`: lá o aviso precisa sair de um
 * service worker. O nosso (`/sw.js`) não guarda nada em cache; só trata o clique no
 * aviso. Se já houver um registrado (o do MSW, no `pnpm dev`), ele serve.
 */
export function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return Promise.resolve(undefined)
  pending ??= navigator.serviceWorker
    .getRegistration()
    .then((existing) => existing ?? navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready))
    .catch(() => undefined)
  return pending
}

/** Prepara o service worker de quem já tinha ligado os avisos em outra visita. */
export function warmUpNotify(): void {
  if (notifyStatus() === 'on') void registration()
}

function outOfSight(): boolean {
  return document.visibilityState !== 'visible' || !document.hasFocus()
}

export async function showNotice(title: string, body: string): Promise<void> {
  if (notifyStatus() !== 'on' || !outOfSight()) return
  // A mesma etiqueta faz o aviso novo tomar o lugar do anterior, em vez de empilhar.
  const options = { body, icon: '/icon-192.png', tag: 'pairmodoro-phase', renotify: true, data: { url: location.href } }
  try {
    const worker = await registration()
    if (worker) return await worker.showNotification(title, options as NotificationOptions)
  } catch {
    // Cai para o aviso direto, abaixo.
  }
  try {
    const notice = new Notification(title, options as NotificationOptions)
    notice.onclick = () => {
      window.focus()
      notice.close()
    }
  } catch {
    // Sem aviso disponível: o som e a tela continuam valendo.
  }
}
