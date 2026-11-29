import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8000' } },
  // unit tests keep running on the in-browser mock, as before; nothing a person runs does
  test: { environment: 'jsdom', exclude: ['e2e/**', 'node_modules/**'], env: { VITE_API_MODE: 'mock' } },
})
