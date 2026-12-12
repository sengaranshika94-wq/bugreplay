import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { forwardConsole: false },
  resolve: { conditions: ['source', 'module', 'browser', 'development|production'] },
})
