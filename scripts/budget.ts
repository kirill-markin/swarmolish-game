import { parseAst } from 'vite'
import { readFile } from 'node:fs/promises'
import { pack } from './dist.ts'

const limit = 150_000
const read = (name: string) => readFile('dist/' + name)

function assets(text: string, pattern: RegExp): string[] {
  return Array.from(text.matchAll(pattern), ([, name]) => name)
}

const page = (await read('index.html')).toString()
const links = [...page.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="\.?\/(assets\/[^"]+)"[^>]*>/g)]
const openingSheets = new Map(links.flatMap(([tag, name]) => {
  const opening = /data-sheet="([^"]+)"/.exec(tag)?.[1]
  return opening ? [[opening, name]] : []
}))
const linked = links.filter(([tag]) => !tag.includes('data-sheet')).map(([, name]) => name)
const styles = linked.filter(name => name.endsWith('.css'))
const styled = (await Promise.all(styles.map(async name => {
  const urls = assets((await read(name)).toString(), /url\(["']?(\.?\/[^"')]+)/g)
  return urls.map(url => localAsset(name, url))
}))).flat()

function localAsset(importer: string, specifier: string): string {
  const url = new URL(specifier, `https://swarmolish.invalid/${importer}`)
  if (url.origin !== 'https://swarmolish.invalid' || !url.pathname.startsWith('/assets/') || !/^\.{0,2}\//.test(specifier)) {
    throw new Error(`Cannot audit static import ${specifier} in dist/${importer}.`)
  }
  return url.pathname.slice(1)
}

async function staticModules(entries: readonly string[]): Promise<Map<string, string>> {
  const modules = new Map<string, string>()
  async function visit(name: string) {
    if (modules.has(name)) return
    const code = (await read(name)).toString()
    modules.set(name, code)
    for (const statement of parseAst(code).body) {
      if ((statement.type === 'ImportDeclaration' || statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportAllDeclaration')
        && statement.source) await visit(localAsset(name, statement.source.value))
    }
  }
  for (const entry of entries) await visit(entry)
  return modules
}

const pageModules = await staticModules(linked.filter(name => name.endsWith('.js')))
// The simulation starts during opening. The ground painter starts after the first frame.
const workers = Array.from(pageModules, ([name, code]) => {
  // With a relative base, Vite resolves worker filenames against import.meta.url.
  const found = assets(code, /new Worker\(new URL\((?:new URL\()?["'`]([^"'`]+)/g)
  if (found.length !== code.split('new Worker(').length - 1) throw new Error(`Cannot find every worker in dist/${name}.`)
  return found.map(url => localAsset(name, url.startsWith('/') ? url : './' + url))
}).flat()
const simulation = workers.filter(name => /^assets\/worker-/.test(name))
if (simulation.length !== 1 || workers.length !== 2 || !workers.some(name => /^assets\/ground\.worker-/.test(name))) {
  throw new Error('Cannot identify the simulation and ground workers in dist/.')
}
const workerModules = await staticModules(simulation)
for (const type of ['.js', '.css', '.woff2']) {
  if (!linked.some(name => name.endsWith(type))) throw new Error(`dist/index.html links no ${type} file.`)
}
function openingSheet(name: string): string {
  const asset = openingSheets.get(name)
  if (!asset?.endsWith('.webp')) throw new Error(`Cannot find the ${name} startup sheet in dist/index.html.`)
  return asset
}

const common = ['index.html', ...linked, ...styled, ...pageModules.keys(), ...workerModules.keys(), openingSheet('first')]
const kilobytes = (size: number) => (size / 1000).toFixed(1) + ' kB'

for (const race of ['humans', 'demons']) {
  const files = await Promise.all([...new Set([...common, openingSheet(race + '-start')])].map(async name => ({
    name, size: pack(name, await read(name)).length,
  })))
  const total = files.reduce((sum, { size }) => sum + size, 0)
  console.log(`Startup size (${race}) ${kilobytes(total)} of ${kilobytes(limit)}`)
  if (total <= limit) continue
  for (const { name, size } of files.toSorted((a, b) => b.size - a.size)) console.error(kilobytes(size), name)
  console.error(`Startup size (${race}) exceeds the limit by ${total - limit} B. See docs/startup.md.`)
  process.exitCode = 1
}
