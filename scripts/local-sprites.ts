import { existsSync } from 'node:fs'

// Ordinary clones use the public release. Artists opt in with npm run art:pull.
if (existsSync('art')) await import('./prepare-sprites.ts')
else await import('./restore-sprites.ts')
