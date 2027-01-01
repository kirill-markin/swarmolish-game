import { execFileSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { archiveAsset, archivePrefix } from '../worker/asset.ts'
import { cdn, request } from './art-cdn.ts'
import { bucket } from './art-sources.ts'
import { publishMaps } from './private-maps.ts'
import { dist } from './dist.ts'

const directory = new URL('assets/', dist)
const files = (await readdir(directory)).map(name => {
  const asset = archiveAsset(name)
  if (!asset) throw new Error('Unexpected release asset: ' + name)
  return { ...asset, name }
})
if (!files.length) throw new Error('Cannot archive an empty release')

// Workers Builds runs Wrangler for both production and branch previews.
if (process.env.WORKERS_CI !== '1' || process.env.WORKERS_CI_BRANCH !== 'main') {
  console.log('Checked release filenames without publishing', { files: files.length })
  process.exit(0)
}

const version = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim()
await publishMaps(version, files.map(file => file.name))

const storage = bucket('swarmolish-assets')
const uploaded = await storage.list(archivePrefix)
const queue = files.values()
let writes = 0

async function publish() {
  for (const { name, key, type } of queue) {
    const bytes = await readFile(new URL(name, directory))
    if (!uploaded.has(key)) {
      await storage.put(key, bytes, type)
      writes++
    }
    const response = await request(cdn + key, {})
    if (response.headers.get('Content-Type')?.split(';')[0] !== type
      || !bytes.equals(Buffer.from(await response.arrayBuffer()))) {
      throw new Error('Release archive does not match the build: ' + key)
    }
  }
}

await Promise.all(Array.from({ length: 6 }, publish))
console.log('Verified release archive', { files: files.length, writes })
