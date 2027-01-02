import { mkdir, readFile, readdir, rename, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { hash } from './art-cdn.ts'
import { bucket } from './art-sources.ts'

const staging = '.wrangler/private-maps'

// A hidden source map still becomes public if it stays in the assets directory.
export function privateMaps(): Plugin {
  return {
    name: 'private-source-maps',
    apply: 'build',
    async writeBundle({ dir }) {
      if (!dir) throw new Error('Expected a website output directory')
      const assets = resolve(dir, 'assets')
      const maps = (await readdir(assets)).filter(file => file.endsWith('.map'))
      if (!maps.some(file => file.startsWith('index-') && file.endsWith('.js.map'))) throw new Error('Missing game entry source map')
      await rm(staging, { recursive: true, force: true })
      await mkdir(staging, { recursive: true })
      for (const file of maps) await rename(resolve(assets, file), resolve(staging, file))
    },
  }
}

// Keep unique statements recognizable after line shifts without publishing source text.
function lineKeys(content: string | null) {
  if (!content) return null
  const lines = content.split('\n')
  const seen = new Set<string>(), repeated = new Set<string>()
  for (const line of lines) {
    if (seen.has(line)) repeated.add(line)
    seen.add(line)
  }
  return lines.map(line => !line.trim() || repeated.has(line) ? null : hash(Buffer.from(line)).slice(0, 16))
}

export async function publishMaps(version: string, files: string[]) {
  const storage = bucket('swarmolish-maps')
  // Generated import-only wrappers have no original source and Vite omits their maps.
  const maps = (await readdir(staging)).filter(name => name.endsWith('.js.map'))
  if (!maps.length || !maps.every(name => files.includes(name.slice(0, -4)))) throw new Error('Stale source maps')
  const queue = maps.values()
  async function publish() {
    for (const file of queue) {
      const map = JSON.parse(await readFile(resolve(staging, file), 'utf8'))
      map.x_lines = map.sourcesContent?.map(lineKeys)
      delete map.sourcesContent
      const bytes = Buffer.from(JSON.stringify(map))
      await storage.put(version + '/' + file, bytes, 'application/json')
    }
  }
  await Promise.all(Array.from({ length: 5 }, publish))
}
