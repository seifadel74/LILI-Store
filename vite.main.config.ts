import { defineConfig } from 'vite'
import { resolve } from 'path'

export default defineConfig({
  resolve: {
    alias: { '@shared': resolve(__dirname, 'src/shared') }
  },
  build: {
    outDir: '.vite/build',
    emptyOutDir: false,
    rollupOptions: {
      input: resolve(__dirname, 'src/main/index.ts'),
      external: ['better-sqlite3', 'electron'],
      output: {
        entryFileNames: 'main.js',
        format: 'cjs'
      }
    }
  }
})
