import { readFile } from 'node:fs/promises'
import { endpoint } from '../src/analytics-delivery.ts'
import { analyticsPlatform, feedbackEndpoint } from '../src/platforms.ts'
import { feedbackChunk } from './feedback-entry.ts'

const base = new URL('https://portal.invalid/games/swarmolish/')

// Follow the references in the emitted files. Vite resolves worker imports and preload
// lists relative to their JS chunk, even when the host serves index.html in a subfolder.
export async function checkPortalFiles(dist: string, files: string[], { analytics, feedback }: { analytics: boolean, feedback: boolean }) {
  const available = new Set(files)
  const linked = new Set(['index.html'])
  const blocked = ['analytics-client', '/analytics/', 'swarmolish.player', 'swarmolish.analytics']
  for (const file of linked) {
    if (!available.has(file)) throw new Error('Missing portal file ' + file)
    if (!/\.(html|svg|css|js)$/.test(file)) continue
    const code = await readFile(dist + '/' + file, 'utf8')
    if (!analytics && blocked.some(token => code.includes(token))) throw new Error('Unexpected analytics in ' + file)
    if (!feedback && /feedback-dialog|error-feedback|\/feedback|feedback-message/.test(code)) {
      throw new Error('Unexpected feedback in ' + file)
    }
    const telemetry = analytics && file.startsWith('assets/analytics-client-')
    const form = feedback && feedbackChunk.test(file)
    if (form && code.includes('feedback-email')) throw new Error('Unexpected email field in ' + file)
    for (const [url] of code.matchAll(/(?:(?:https?|wss?):|(?<=["'`]))\/\/[^\s"'`<>\\]+/gi)) {
      if (form && url === feedbackEndpoint) continue
      if (url === 'http://www.w3.org/2000/svg' || telemetry && (url === endpoint || analyticsPlatform(url))) continue
      throw new Error(`Unexpected external URL ${url} in ${file}`)
    }

    function link(specifier: string, importer: string) {
      if (specifier.startsWith('#') || specifier.startsWith('data:')) return
      const url = new URL(specifier, new URL(importer, base))
      const path = url.pathname.slice(base.pathname.length)
      if (!url.href.startsWith(base.href) || specifier.startsWith('/') || !available.has(path)) {
        throw new Error(`Missing or nonportable reference ${specifier} in ${file}`)
      }
      linked.add(path)
    }

    if (/["'`]\/assets\//.test(code)) throw new Error('Root-relative asset URL in ' + file)
    const fetches = /\bfetch\(\s*["'`]([^"'`]+)["'`]/g
    for (const [, path] of code.matchAll(fetches)) {
      if (form && path === feedbackEndpoint) continue
      link(path, 'index.html')
    }
    if (file.endsWith('.js')) {
      // Includes lazy imports, the worker retry URL and Vite's generated asset URLs.
      const assets = /["'`]([^"'\s`]+\.(?:js|css|webp|mp3|woff2|svg)(?:\?[^"'`]*)?)["'`]/g
      for (const [, path] of code.replace(fetches, '').matchAll(assets)) link(path, file)
      const workers = [...code.matchAll(/new Worker\(new URL\((?:new URL\()?["'`]([^"'`]+)["'`],import\.meta\.url[^;]*?type:["'`]module["'`]/g)]
      if (workers.length !== code.split('new Worker(').length - 1) throw new Error('Cannot audit module workers in ' + file)
      for (const [, path] of workers) link(path, file)
    } else {
      for (const [, path] of code.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) link(path, file)
      for (const [, path] of code.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi)) link(path, file)
    }
  }
  for (const file of available) {
    if (!linked.has(file)) throw new Error('Unreferenced portal file ' + file)
  }
}
