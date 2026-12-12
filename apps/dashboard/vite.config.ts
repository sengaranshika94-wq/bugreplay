import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1', port: 5180, strictPort: true, forwardConsole: false,
    proxy: { '/api/v1/': 'http://127.0.0.1:4100' },
  },
})
