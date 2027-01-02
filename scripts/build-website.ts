import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type InlineConfig } from 'vite'
import { website } from '../src/platforms.ts'
import { request } from './art-cdn.ts'
import { sitemap } from './sitemap.ts'
import { buildDefines, locale, localeModules } from '../vite.config.mjs'

const shared = {
  configFile: false, publicDir: false, define: buildDefines('website'),
  plugins: [localeModules()], logLevel: 'warn',
} satisfies InlineConfig

// The game has already passed its standalone startup budget. Keep its entry and hashed assets independent.
await rename('dist/index.html', 'dist/play.html')
const client = await build({ ...shared, build: {
  emptyOutDir: false, rolldownOptions: { input: 'website/main.ts' },
} })
if (!('output' in client)) throw new Error('Expected one website bundle')
const script = client.output.find(item => item.type === 'chunk' && item.isEntry)
const style = client.output.find(item => item.fileName.endsWith('.css'))
if (!script || !style) throw new Error('Missing website script or stylesheet')

// Bundle server-side only so the Bestiary can use the same TypeScript, atlases and locale as the game.
await build({ ...shared, build: {
  ssr: 'website/pages.ts', outDir: '.wrangler/website', emptyOutDir: true,
  rolldownOptions: { output: { entryFileNames: 'pages.mjs' } },
}, plugins: [...shared.plugins, {
  name: 'local-bestiary-art',
  // Node resolves the artist build's new URL() against the server bundle, not the game assets.
  async load(id) {
    if (!id.endsWith('.webp.ts') || !id.includes('/src/generated/')) return
    const { default: url } = await import(id)
    if (url.startsWith('file:')) return `export { default } from ${JSON.stringify(fileURLToPath(url) + '?url&no-inline')}`
  },
}] })
const { render }: typeof import('../website/pages.ts') = await import('../.wrangler/website/pages.mjs')
const pages = await render(locale, script.fileName, style.fileName)
const allPages = [...pages, { path: '/play', html: await readFile('dist/play.html', 'utf8') }]
const paths = new Set(allPages.map(page => page.path))
if (paths.size !== allPages.length) throw new Error('Duplicate public page path')
for (const { path, html } of pages) {
  for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="(\/[^"#?]*)/g)) {
    if (!paths.has(href)) throw new Error(`Broken link on ${path}: ${href}`)
  }
  const file = 'dist' + path + (path.endsWith('/') ? 'index.html' : '.html')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, html, { flag: 'wx' })
}
const previous = process.env.WORKERS_CI === '1'
  ? await (await request(website + '/sitemap.xml?analytics=off', {})).text()
  : ''
await writeFile('dist/sitemap.xml', sitemap(allPages, previous, new Date().toISOString().slice(0, 10)))
await writeFile('dist/release.json', shared.define['import.meta.env.VITE_SWARM_VERSION'])
await writeFile('dist/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${website}/sitemap.xml\n`)
console.log('Generated public HTML pages', paths.size)
