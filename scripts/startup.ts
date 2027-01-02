import { readdir, readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { BlockList } from 'node:net'
import { networkInterfaces } from 'node:os'
import { extname, join, relative } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { dist, pack } from './dist.ts'

// This port gives the page its own browser storage, which it erases before every load. Never serve the real game here.
const port = 47391
const bytesPerMs = 1_600_000 / 8 / 1000
const latencyMs = 150
const chunkSize = 2048

const types: Readonly<Record<string, string>> = {
  '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
}

type File = Readonly<{ type: string, body: Buffer, gzip: boolean }>

async function open(name: string): Promise<File> {
  const type = types[extname(name)]
  if (!type) throw new Error(`Add the content type of dist/${name} to scripts/startup.ts.`)
  const original = await readFile(new URL(name, dist))
  const body = pack(name, original)
  return { type, body, gzip: body !== original }
}

const entries = await readdir(dist, { recursive: true, withFileTypes: true }).catch(cause => {
  throw new Error('Cannot read dist/. Run npm run build first.', { cause })
})
const names = entries.filter(entry => entry.isFile() &&
  (entry.name === 'play.html' || entry.name === 'favicon.svg' || entry.parentPath.endsWith('/assets')))
  .map(({ parentPath, name }) => relative(fileURLToPath(dist), join(parentPath, name)))
const files = new Map(await Promise.all(names.map(async name => ['/' + name, await open(name)] as const)))
const measuringPage = await readFile(new URL('startup.html', import.meta.url))

// All downloads share one slow link and take turns by chunk.
let linkFree = 0
async function sendSlowly(response: ServerResponse, body: Buffer): Promise<void> {
  // A new request must not hold up the downloads already on the link.
  let time = performance.now() + latencyMs
  await sleep(latencyMs)
  for (let sent = 0; sent < body.length; sent += chunkSize) {
    const chunk = body.subarray(sent, sent + chunkSize)
    time = linkFree = Math.max(time, linkFree) + chunk.length / bytesPerMs
    await sleep(Math.max(0, time - performance.now()))
    // The page drops the rest of the game as soon as the battle appears.
    if (response.destroyed) return
    response.write(chunk)
  }
  response.end()
}

function answer({ url }: IncomingMessage, response: ServerResponse): void {
  response.setHeader('Cache-Control', 'no-store')
  if (url === '/') {
    response.setHeader('Content-Type', types['.html']).end(measuringPage)
    return
  }
  const file = files.get(url ?? '')
  if (!file) {
    response.writeHead(404).end()
    return
  }
  response.setHeader('Content-Type', file.type).setHeader('Content-Length', file.body.length)
  if (file.gzip) response.setHeader('Content-Encoding', 'gzip')
  void sendSlowly(response, file.body)
}

// Home networks and Tailscale. A machine with a public address must not offer the page to the internet.
const local = new BlockList()
local.addSubnet('10.0.0.0', 8)
local.addSubnet('172.16.0.0', 12)
local.addSubnet('192.168.0.0', 16)
local.addSubnet('100.64.0.0', 10)
const addresses = Object.values(networkInterfaces()).flatMap(list => list ?? [])
  .filter(({ family, address }) => family === 'IPv4' && local.check(address))
  .map(({ address }) => address)

for (const host of ['127.0.0.1', ...addresses]) {
  createServer(answer).listen(port, host, () => console.log(`http://${host}:${port}/`))
}
console.log(`Open one of these addresses${addresses.length ? '. A phone on the same network can use any but the first' : ' on this computer. It has no local network address for a phone'}. Press Ctrl+C to stop.`)
