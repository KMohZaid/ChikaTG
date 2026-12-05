import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'mock-virtual-pwa-register',
      resolveId(id) {
        if (id === 'virtual:pwa-register') return '\0virtual:pwa-register'
        return null
      },
      load(id) {
        if (id === '\0virtual:pwa-register') {
          return 'export function registerSW() { return async () => {} }'
        }
        return null
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify('test-version'),
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    globals: true,
  },
})
