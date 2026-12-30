import { createHash } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'

export const cdn = 'https://assets.swarmolish.com/'
export const releaseFile = 'sprites.lock.json'

export function hash(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function request(url: string, options: RequestInit) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30_000) })
      if (response.ok) return response
      throw new Error(`${response.status} ${url}: ${(await response.text()).slice(0, 300)}`)
    } catch (error) {
      if (attempt === 3) throw error
      console.warn('Retrying artwork request', { url, attempt, error })
      await setTimeout(1000 * attempt)
    }
  }
}

export async function download(digest: string, extension: 'webp' | 'gz') {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid artwork digest')
  const url = cdn + 'v1-' + digest + '.' + extension
  const response = await request(url, { headers: { Origin: 'https://swarmolish.com' } })
  const bytes = Buffer.from(await response.arrayBuffer())
  if (hash(bytes) !== digest) throw new Error('Integrity check failed for ' + url)
  return bytes
}
