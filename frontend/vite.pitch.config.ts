// Static pitch deck: one classic script and one stylesheet (fonts inlined) that open from the file system.
// An ES-module build would not: browsers block module scripts on file://.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  base: './',
  publicDir: false, // the photos the deck uses are copied by `make pitch`, not the whole dataset
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: '../docs/pitch',
    emptyOutDir: false,
    lib: { entry: 'src/features/pitch/standalone.tsx', formats: ['iife'], name: 'ReonSightPitch', fileName: () => 'pitch.js', cssFileName: 'pitch' },
  },
})
