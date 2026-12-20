import { useEffect } from 'react'

let locks = 0
let saved: { overflow: string; gutter: string } | null = null

/**
 * Trava a rolagem da página enquanto um diálogo ou painel está aberto por cima dela; no
 * celular, sem isso, o dedo rola o fundo. Conta os pedidos: com dois abertos, só destrava
 * quando o último fecha.
 */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const root = document.documentElement
    if (locks === 0) {
      saved = { overflow: root.style.overflow, gutter: root.style.scrollbarGutter }
      // Barra de rolagem que ocupa espaço (Windows): guarda o lugar dela, para a página não pular de lado.
      if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable'
      root.style.overflow = 'hidden'
    }
    locks += 1
    return () => {
      locks -= 1
      if (locks > 0 || !saved) return
      root.style.overflow = saved.overflow
      root.style.scrollbarGutter = saved.gutter
      saved = null
    }
  }, [active])
}

/** Tela estreita, abaixo do `sm` do Tailwind (40rem): onde os painéis viram uma folha por cima da página. */
export function isNarrow(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 39.99rem)').matches
}
