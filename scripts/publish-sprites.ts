import { readFileSync, readdirSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { key } from './prepare-sprites.ts'
import { inputs, opening, output, pages } from './sprite-files.ts'
import { download, hash, releaseFile } from './art-cdn.ts'
import { bucket, localSources, release, syncSources } from './art-sources.ts'

const sources = localSources()
if (!Object.keys(sources).length || inputs(sources) !== key) throw new Error('Restore sources before publication')
const missing = Object.keys(release().sources).filter(path => !sources[path])
if (missing.length && !process.argv.includes('--allow-removal')) {
  throw new Error('Missing originals. Run npm run art:pull or review removals first: ' + missing.join(', '))
}
await syncSources(sources, 'publish')
const storage = bucket('swarmolish-assets')
const uploaded = await storage.list('v1-')
let writes = 0

async function publish(bytes: Buffer, extension: 'webp' | 'gz') {
  const digest = hash(bytes)
  const name = 'v1-' + digest + '.' + extension
  if (!uploaded.has(name)) {
    uploaded.add(name)
    const type = extension === 'webp' ? 'image/webp' : 'application/gzip'
    await storage.put(name, bytes, type)
    await download(digest, extension)
    writes++
  }
  return digest
}

const images = pages(output)
const pending = images.values()
const digests = new Map<string, string>()
async function uploadPages() {
  for (const { name, path } of pending) digests.set(name, await publish(readFileSync(path), 'webp'))
}
await Promise.all(Array.from({ length: 5 }, uploadPages))
const files = readdirSync(output).filter(name => opening.has(name) || name.endsWith('.json')).sort()
const pack = {
  files: Object.fromEntries(files.map(name => [name, readFileSync(output + '/' + name).toString('base64')])),
  images: Object.fromEntries(images.map(({ name }) => [name, digests.get(name)])),
}
const manifest = await publish(gzipSync(JSON.stringify(pack)), 'gz')
if (inputs() !== key) throw new Error('Artwork changed during publication. Run npm run sprites:publish again.')
await writeFile(releaseFile + '.tmp', JSON.stringify({ inputs: key, manifest, sources }, null, 2) + '\n')
await rename(releaseFile + '.tmp', releaseFile)
console.log('Published artwork', { manifest, pages: images.length, files: files.length, writes })
