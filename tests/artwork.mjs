import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { loadImage } from '@napi-rs/canvas'
import { cdn, download } from '../scripts/art-cdn.ts'

// Exercise the same pages in an artist's checkout and a credential-free clone.
const cache = new Map()
export async function sheetImage(name) {
  const page = new URL('../src/generated/' + name + '.webp', import.meta.url)
  const local = !existsSync(page) && name.startsWith('terrain-')
    ? new URL('../art/environment/' + name.slice(8) + '.webp', import.meta.url) : page
  if (existsSync(local)) return loadImage(await readFile(local))
  const { default: url } = await import(page.href + '.ts')
  if (!url.startsWith(cdn + 'v1-') || !url.endsWith('.webp')) throw new Error('Unpublished page ' + name)
  if (!cache.has(url)) cache.set(url, download(url.slice(cdn.length + 3, -5), 'webp'))
  return loadImage(await cache.get(url))
}
