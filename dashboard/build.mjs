import { build } from 'vite'

await build({
  configFile: false, root: 'ui',
  build: { outDir: '../dist/ui', emptyOutDir: true, assetsInlineLimit: 0 },
})
await build({
  configFile: false,
  build: {
    target: 'es2023', outDir: 'dist/worker',
    lib: { entry: 'worker.ts', formats: ['es'], fileName: () => 'worker.js' },
  },
})
