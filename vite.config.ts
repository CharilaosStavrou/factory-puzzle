import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Lets the start screen appear before the styles of the game are here. `main.tsx` switches them on. */
const lateStyles: Plugin = {
  name: 'late-styles',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html) => html.replace('<link rel="stylesheet"', '<link rel="stylesheet" media="print"') },
}

export default defineConfig({
  plugins: [react(), lateStyles],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    // Libraries change rarely. In files of their own they stay in the browser when only the game changes.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand|@react-three[\\/]fiber)[\\/]/ },
          ],
        },
      },
    },
  },
  test: { include: ['src/**/*.test.ts', 'tools/**/*.test.ts'] },
})
