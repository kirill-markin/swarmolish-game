import { readFile } from 'node:fs/promises'
import { dist, pack } from './dist.ts'

const limit = 135_000
const read = (name: string) => readFile(new URL(name, dist))

function assets(text: string, pattern: RegExp): string[] {
  return Array.from(text.matchAll(pattern), ([, name]) => name)
}

const page = (await read('index.html')).toString()
const links = [...page.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="\/(assets\/[^"]+)"[^>]*>/g)]
const openingSheets = new Map(links.flatMap(([tag, name]) => {
  const opening = /data-sheet="([^"]+)"/.exec(tag)?.[1]
  return opening ? [[opening, name]] : []
}))
const linked = links.filter(([tag]) => !tag.includes('data-sheet')).map(([, name]) => name)
const styles = linked.filter(name => name.endsWith('.css'))
const styled = (await Promise.all(styles.map(async name =>
  assets((await read(name)).toString(), /url\(["']?\/(assets\/[^"')]+)/g)))).flat()

// The simulation starts during opening. The ground painter starts after the first frame.
const workers = (await Promise.all(linked.filter(name => name.endsWith('.js')).map(async name => {
  const code = (await read(name)).toString()
  const found = assets(code, /new Worker\(new URL\(["'`]\/(assets\/[^"'`]+)/g)
  if (found.length !== code.split('new Worker(').length - 1) throw new Error(`Cannot find every worker in dist/${name}.`)
  return found
}))).flat()
const simulation = workers.filter(name => /^assets\/worker-/.test(name))
if (simulation.length !== 1 || workers.length !== 2 || !workers.some(name => /^assets\/ground\.worker-/.test(name))) {
  throw new Error('Cannot identify the simulation and ground workers in dist/.')
}
for (const type of ['.js', '.css', '.woff2']) {
  if (!linked.some(name => name.endsWith(type))) throw new Error(`dist/index.html links no ${type} file.`)
}
function openingSheet(name: string): string {
  const asset = openingSheets.get(name)
  if (!asset?.endsWith('.webp')) throw new Error(`Cannot find the ${name} startup sheet in dist/index.html.`)
  return asset
}

const common = ['index.html', ...linked, ...styled, ...simulation, openingSheet('first')]
const kilobytes = (size: number) => (size / 1000).toFixed(1) + ' kB'

for (const race of ['humans', 'demons']) {
  const files = await Promise.all([...new Set([...common, openingSheet(race + '-start')])].map(async name => ({
    name, size: pack(name, await read(name)).length,
  })))
  const total = files.reduce((sum, { size }) => sum + size, 0)
  console.log(`Startup size (${race}) ${kilobytes(total)} of ${kilobytes(limit)}`)
  if (total <= limit) continue
  for (const { name, size } of files.toSorted((a, b) => b.size - a.size)) console.error(kilobytes(size), name)
  console.error('The first battle loads too much. See docs/startup.md.')
  process.exitCode = 1
}
