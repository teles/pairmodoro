import { useState, type ReactNode } from 'react'
import { promptInstall, useInstallMode, type InstallMode } from '../install'
import { InstallGuide } from './InstallGuide'

/**
 * O que um botão "Instalar" faz: no Android e no computador, abre a janela do navegador; no
 * iPhone, mostra os passos do Safari. `guide` precisa estar na tela para os passos aparecerem.
 */
export function useInstall(): { mode: InstallMode; start: () => void; guide: ReactNode } {
  const mode = useInstallMode()
  const [guideOpen, setGuideOpen] = useState(false)
  const start = () => {
    if (mode === 'prompt') void promptInstall()
    else if (mode === 'ios') setGuideOpen(true)
  }
  return { mode, start, guide: <InstallGuide open={guideOpen} onClose={() => setGuideOpen(false)} /> }
}
