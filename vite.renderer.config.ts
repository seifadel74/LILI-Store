import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@shared': resolve(__dirname, 'src/shared') }
  },
  base: './',
  build: {
    outDir: '.vite/renderer/main_window',
    emptyOutDir: true
  }
})
