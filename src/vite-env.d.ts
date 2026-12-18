/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "on" liga a API simulada (MSW). Qualquer outro valor usa o servidor de verdade. */
  readonly VITE_MOCKS?: string
}
