import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  envDir: '../..',
  server: {
    forwardConsole: false,
    proxy: { '^/api/v1/events$': 'http://127.0.0.1:4100' },
  },
  resolve: { conditions: ['source', 'module', 'browser', 'development|production'] },
})
