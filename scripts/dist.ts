import { extname } from 'node:path'
import { gzipSync } from 'node:zlib'

export const dist = new URL('../dist/', import.meta.url)

// The bytes a browser downloads. Images and fonts are already compressed.
export function pack(name: string, body: Buffer): Buffer {
  return ['.html', '.js', '.css'].includes(extname(name)) ? gzipSync(body) : body
}
