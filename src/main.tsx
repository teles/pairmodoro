import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { I18nProvider } from './i18n'
import './index.css'

async function start() {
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
}

void start()
