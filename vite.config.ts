import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Com VITE_MOCKS=off o app fala com o Worker local (`pnpm dev:api`).
const useWorker = process.env.VITE_MOCKS === 'off'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  server: {
    proxy: useWorker
      ? { '/api': { target: 'http://127.0.0.1:8787', ws: true, changeOrigin: true } }
      : undefined,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'shared/**/*.test.ts'],
    css: false,
  },
})
