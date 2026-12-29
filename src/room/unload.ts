import { useEffect } from 'react'

/**
 * Enquanto `active`, o navegador pergunta antes de fechar a aba, recarregar ou ir para outro
 * site. O texto da pergunta é do navegador, não dá para trocar. No celular, quase nenhum
 * navegador pergunta: lá, quem protege é o diálogo da própria sala (botão Sair e logo).
 */
export function useUnloadWarning(active: boolean): void {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Navegadores mais antigos só perguntam com este campo preenchido.
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}
