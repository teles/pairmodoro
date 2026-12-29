import { useEffect } from 'react'

/** O navegador sabe manter a tela ligada (Screen Wake Lock). Sem isso, a opção nem aparece. */
export function wakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator
}

/**
 * Mantém a tela do aparelho ligada enquanto `active`: ela não apaga nem bloqueia sozinha, e o
 * celular não derruba a conexão da sala no meio do foco.
 *
 * O navegador solta a trava por conta própria quando a página sai de vista (outra aba, app em
 * segundo plano, tela bloqueada à mão): na volta, ela é pedida de novo. Se o navegador recusar
 * (economia de bateria, por exemplo), a sala segue igual, só sem a trava.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !wakeLockSupported()) return
    let sentinel: WakeLockSentinel | null = null
    let asking = false
    let stopped = false

    const hold = async () => {
      if (stopped || asking || document.visibilityState !== 'visible') return
      if (sentinel && !sentinel.released) return
      asking = true
      try {
        const next = await navigator.wakeLock.request('screen')
        // O efeito pode ter sido desfeito enquanto o pedido estava no ar.
        if (stopped) void next.release().catch(() => {})
        else sentinel = next
      } catch {
        // Recusado pelo navegador ou pelo sistema: fica sem a trava.
      } finally {
        asking = false
      }
    }

    const onVisibility = () => void hold()
    void hold()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVisibility)
      void sentinel?.release().catch(() => {})
    }
  }, [active])
}
