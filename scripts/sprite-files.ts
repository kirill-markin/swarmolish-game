import { createHash } from 'node:crypto'
import { globSync, readFileSync, readdirSync } from 'node:fs'
import { mkdtemp, rename, rm } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localSources, type Sources } from './art-sources.ts'

export const output = 'src/generated'
export const stamp = '.sprites'
const modules = new Set<string>()
// Track the generator's actual imports, including shared drawing code in src/.
const hooks = registerHooks({
  load(url, context, next) {
    if (url.startsWith('file:') && url.endsWith('.ts')) modules.add(relative(process.cwd(), fileURLToPath(url)))
    return next(url, context)
  },
})
export const { renderSprites } = await import('./sprites.ts')
hooks.deregister()

function digest(files: string[], dir: string, sources: Sources = {}) {
  const hash = createHash('sha256')
  for (const file of files.sort()) {
    const bytes = sources[file] ? Buffer.from(sources[file], 'hex')
      : createHash('sha256').update(readFileSync(dir + '/' + file)).digest()
    hash.update(file).update('\0').update(bytes)
  }
  return hash.digest('hex')
}

export function inputs(sources = localSources()) {
  return digest([...modules, 'package-lock.json', ...Object.keys(sources)], '.', sources)
}

export function outputs(dir: string) {
  const names = readdirSync(dir).filter(name => name !== stamp)
  return digest(names, dir)
}

export const opening = new Set(['first.webp', 'demons-start.webp', 'humans-start.webp'])

// Keep the startup sheets on the game's origin. Each other page has an independent URL.
export function pages(dir: string) {
  const sheets = readdirSync(dir).filter(name => name.endsWith('.webp') && !opening.has(name))
  const terrain = globSync('art/environment/*.webp').filter(path => !path.endsWith('/lodge.webp'))
  return [
    ...sheets.map(name => ({ name, path: dir + '/' + name })),
    ...terrain.map(path => ({ name: 'terrain-' + path.split('/').at(-1), path })),
  ].sort((a, b) => a.name < b.name ? -1 : a.name === b.name ? 0 : 1)
}

export async function generate(write: (stage: string) => Promise<void>) {
  const stage = await mkdtemp('src/.sprites-')
  try {
    await write(stage)
    await rm(output, { recursive: true, force: true })
    await rename(stage, output)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}
