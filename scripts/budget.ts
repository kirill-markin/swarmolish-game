import { readFile } from 'node:fs/promises'
import { dist, pack } from './dist.ts'

// Compressed bytes a new player may load before the first battle appears.
const limit = 131_000

const read = (name: string) => readFile(new URL(name, dist))

function assets(text: string, pattern: RegExp): string[] {
  return Array.from(text.matchAll(pattern), ([, name]) => name)
}

// Vite lists the entry script, its static imports, the styles, the font and the first sprite sheet in the page.
const page = (await read('index.html')).toString()
const linked = assets(page, /<(?:script|link)\b[^>]*\b(?:src|href)="\/(assets\/[^"]+)"/g)
const styled = (await Promise.all(linked.filter(name => name.endsWith('.css')).map(async name =>
  assets((await read(name)).toString(), /url\(["']?\/(assets\/[^"')]+)/g)))).flat()

// The first battle starts every worker that these scripts can start.
const workers = (await Promise.all(linked.filter(name => name.endsWith('.js')).map(async name => {
  const code = (await read(name)).toString()
  const found = assets(code, /new Worker\(new URL\(["'`]\/(assets\/[^"'`]+)/g)
  if (found.length !== code.split('new Worker(').length - 1) throw new Error(`Cannot find the file of every worker in dist/${name}. Update scripts/budget.ts.`)
  return found
}))).flat()
// The first sprite sheet and the font are counted through their links.
for (const type of ['.js', '.css', '.webp', '.woff2']) {
  if (!linked.some(name => name.endsWith(type))) throw new Error(`dist/index.html links no ${type} file, so the startup size is incomplete. Restore the link or update scripts/budget.ts.`)
}
if (!workers.length) throw new Error('Cannot find the startup workers in dist/. Update scripts/budget.ts.')

const files = await Promise.all([...new Set(['index.html', ...linked, ...styled, ...workers])].map(async name => ({
  name, size: pack(name, await read(name)).length,
})))
const total = files.reduce((sum, { size }) => sum + size, 0)
const kilobytes = (size: number) => (size / 1000).toFixed(1).padStart(6) + ' kB'

if (total > limit) {
  for (const { name, size } of files.toSorted((a, b) => b.size - a.size)) console.error(kilobytes(size), name)
  console.error(kilobytes(total), 'total')
  console.error(kilobytes(limit), 'limit')
  console.error('The first battle loads too much. Load it later or make it smaller. See docs/startup.md.')
  process.exitCode = 1
} else {
  console.log(`Startup size ${kilobytes(total).trim()} of ${kilobytes(limit).trim()}`)
}
