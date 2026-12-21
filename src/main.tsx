import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { I18nProvider } from './i18n'
import { listenForInstall } from './install'
import { captureOrigin } from './room/origin'
import { watchStaleAssets } from './recover'
import './index.css'

async function start() {
  watchStaleAssets()
  listenForInstall()
  captureOrigin()
  // Com VITE_MOCKS=on (padrão do `pnpm dev`), a API e o WebSocket são simulados pelo MSW.
  const mocks = import.meta.env.VITE_MOCKS === 'on'
  if (mocks) {
    const { enableMocks } = await import('./mocks/browser')
    await enableMocks()
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <I18nProvider>
        <App mocks={mocks} />
      </I18nProvider>
    </StrictMode>,
  )

  // O service worker do site (avisos e app instalável). Com os mocks, quem ocupa o lugar é o do MSW.
  if (!mocks && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
}

void start()
