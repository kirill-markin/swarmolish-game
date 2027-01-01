import { existsSync, globSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { hash, releaseFile, request } from './art-cdn.ts'

export type Sources = Record<string, string>

export function localSources(): Sources {
  return Object.fromEntries(globSync('art/**/*.{png,webp}').sort().map(path => [path, hash(readFileSync(path))]))
}

export function release() {
  const lock: { inputs: string, manifest: string, sources: Sources } = JSON.parse(readFileSync(releaseFile, 'utf8'))
  if (!lock.sources || !Object.keys(lock.sources).length) throw new Error('Missing artwork inventory')
  for (const [path, digest] of Object.entries(lock.sources)) {
    if (!/^art\/(?:[\w-]+\/)*[\w-]+\.(png|webp)$/.test(path) || !/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error('Invalid source entry ' + path)
    }
  }
  return lock
}

export function bucket(name: 'swarmolish-sources' | 'swarmolish-assets' | 'swarmolish-maps') {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID
  const token = process.env.CLOUDFLARE_API_TOKEN
  if (account !== '8043583fc46aba57766e5d8224067c1e' || !token) throw new Error('Missing Swarmolish credentials in .env')
  const endpoint = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/r2/buckets/' + name + '/objects'
  const headers = { Authorization: 'Bearer ' + token }
  async function list(prefix: string) {
    const keys = new Set<string>()
    let cursor = ''
    do {
      const query = new URLSearchParams({ prefix, per_page: '1000' })
      if (cursor) query.set('cursor', cursor)
      const page = await (await request(endpoint + '?' + query, { headers })).json()
      if (!page.success || !Array.isArray(page.result)) throw new Error('Cannot list ' + name)
      for (const object of page.result) keys.add(object.key)
      cursor = page.result_info?.cursor
    } while (cursor)
    return keys
  }
  async function put(key: string, bytes: Buffer, type: string) {
    const response = await request(endpoint + '/' + key, {
      method: 'PUT', headers: { ...headers, 'Content-Type': type }, body: bytes,
    })
    if (!(await response.json()).success) throw new Error('R2 upload failed for ' + key)
  }
  async function get(key: string, digest: string) {
    const bytes = Buffer.from(await (await request(endpoint + '/' + key, { headers })).arrayBuffer())
    if (hash(bytes) !== digest) throw new Error('Source integrity check failed for ' + key)
    return bytes
  }
  return { list, put, get }
}

export async function syncSources(sources: Sources, mode: 'pull' | 'publish') {
  const storage = bucket('swarmolish-sources')
  const uploaded = mode === 'publish' ? await storage.list('source-') : new Set<string>()
  const pending = Object.entries(sources).values()
  let count = 0
  async function sync() {
    for (const [path, digest] of pending) {
      const ext = path.split('.').at(-1)
      const key = 'source-' + digest + '.' + ext
      if (mode === 'pull') {
        if (existsSync(path)) {
          if (hash(readFileSync(path)) !== digest) throw new Error('Move your local changes aside before restoring ' + path)
          continue
        }
        const data = await storage.get(key, digest)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, data, { flag: 'wx' })
      } else {
        if (uploaded.has(key)) continue
        uploaded.add(key)
        const data = readFileSync(path)
        if (hash(data) !== digest) throw new Error('Artwork changed during upload')
        await storage.put(key, data, 'image/' + ext)
        await storage.get(key, digest)
      }
      count++
    }
  }
  await Promise.all(Array.from({ length: 5 }, sync))
  console.log('Source artwork', { mode, count })
}
