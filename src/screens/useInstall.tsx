import { useState, type ReactNode } from 'react'
import { promptInstall, useInstallMode, type InstallMode } from '../install'
import { InstallGuide } from './InstallGuide'

/**
 * O que um botão "Instalar" faz: abre a janela do navegador quando ele já liberou; senão, mostra
 * os passos (do Safari no iPhone, do menu do navegador no Android). `guide` precisa estar na tela
 * para os passos aparecerem.
 */
export function useInstall(): { mode: InstallMode; start: () => void; guide: ReactNode } {
  const mode = useInstallMode()
  const [guideOpen, setGuideOpen] = useState(false)
  const start = () => {
    if (mode === 'prompt') void promptInstall()
    else if (mode !== 'none') setGuideOpen(true)
  }
  return {
    mode,
    start,
    guide: (
      <InstallGuide platform={mode === 'ios' ? 'ios' : 'android'} open={guideOpen && mode !== 'prompt'} onClose={() => setGuideOpen(false)} />
    ),
  }
}
