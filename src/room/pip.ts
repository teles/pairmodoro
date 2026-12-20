/**
 * Mini janela do timer, que fica por cima das outras janelas (Document Picture-in-Picture).
 * Só existe no Chrome e no Edge do computador; nos outros navegadores o botão nem aparece.
 *
 * A janela nasce vazia: copiamos para ela os estilos e o tema da página, e o React desenha
 * o conteúdo lá dentro por um portal, então ela acompanha a sala sem conexão própria.
 */

import { useCallback, useEffect, useState } from 'react'

interface DocumentPictureInPicture {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>
  readonly window: Window | null
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPicture
  }
}

export function pipSupported(): boolean {
  return typeof window !== 'undefined' && 'documentPictureInPicture' in window && window.self === window.top
}

/** Abre a mini janela (só depois de um clique). `null` se o navegador recusar. */
export async function openPip(title: string, size = { width: 320, height: 200 }): Promise<Window | null> {
  const api = window.documentPictureInPicture
  if (!api) return null
  try {
    const pip = await api.requestWindow(size)
    const doc = pip.document
    doc.title = title
    // Tema e idioma: o CSS escuro depende do `data-theme` (ou do sistema, que a janela já herda).
    const theme = document.documentElement.dataset.theme
    if (theme) doc.documentElement.dataset.theme = theme
    doc.documentElement.lang = document.documentElement.lang
    for (const sheet of Array.from(document.styleSheets)) copySheet(sheet, doc)
    return pip
  } catch {
    return null
  }
}

/** No build, os estilos são arquivos (`<link>`); no `pnpm dev`, o Vite injeta `<style>`. */
function copySheet(sheet: CSSStyleSheet, doc: Document): void {
  try {
    if (sheet.href) {
      const link = doc.createElement('link')
      link.rel = 'stylesheet'
      link.href = sheet.href
      doc.head.append(link)
      return
    }
    const style = doc.createElement('style')
    style.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n')
    doc.head.append(style)
  } catch {
    // Folha de outro endereço, que não deixa ler as regras: fica de fora.
  }
}

/** O título da mini janela acompanha o nome da sala. */
function setPipTitle(pip: Window, title: string): void {
  pip.document.title = title
}

/** A mini janela aberta, ou `null`. Fecha sozinha quando a pessoa sai da sala. */
export function useMiniWindow(title: string) {
  const [pip, setPip] = useState<Window | null>(null)
  const [supported] = useState(pipSupported)

  const open = useCallback(async () => {
    if (pip) return pip.focus()
    const opened = await openPip(title)
    if (!opened) return
    opened.addEventListener('pagehide', () => setPip(null), { once: true })
    setPip(opened)
  }, [pip, title])

  useEffect(() => () => pip?.close(), [pip])
  useEffect(() => {
    if (pip) setPipTitle(pip, title)
  }, [pip, title])

  return { supported, pip, open }
}
