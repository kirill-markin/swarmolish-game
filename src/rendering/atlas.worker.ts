import type { Scar } from '../generation/scars.ts'
import type { Town } from '../kingdom.ts'
import { overviewStep, tileStep, type Tile } from './atlas-tiles.ts'
import type { WorldLayout } from '../generation/campaign-base.ts'
import type { AtlasPlan } from '../generation/world-network.ts'
import { paintAtlasSketch, paintWorldAtlas } from './world-ground.ts'
import groves from '../generated/groves.webp.ts'

async function atlas(port: MessagePort) {
  const plan = new Promise<AtlasPlan>((resolve, reject) => {
    port.onmessageerror = () => reject(new Error('Cannot read the terrain plan from the world planner.'))
    port.onmessage = ({ data }: MessageEvent<AtlasPlan>) => {
      port.close()
      resolve(data)
    }
  })
  const [world, trees] = await Promise.all([plan, decode(groves)])
  return paintWorldAtlas(world, trees)
}

async function decode(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Cannot load ${url}: HTTP ${response.status}`)
  const bitmap = await createImageBitmap(await response.blob())
  const { width, height } = bitmap
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, width, height)
}

// Vite emits URLs only. Decoded pages belong to this worker, never to individual tiles.
const urls = import.meta.glob<string>('../generated/terrain-*.webp.ts',
  { eager: true, import: 'default' })
const cache = new Map<string, ImageData>()
const unavailableUntil = new Map<string, number>()
let bytes = 0

async function page(key: string, signal: AbortSignal) {
  const loaded = cache.get(key)
  if (loaded) {
    cache.delete(key)
    cache.set(key, loaded)
    return loaded
  }
  const url = urls['../generated/terrain-' + key + '.webp.ts']
  const image = await decode(url, AbortSignal.any([signal, AbortSignal.timeout(6000)])).catch(error => {
    if (signal.aborted) throw error
    // Many adjacent tiles can need the same missing page.
    unavailableUntil.set(key, performance.now() + 750)
    console.warn('Using native terrain until inspection sprites are available', { url, error })
    throw error
  })
  unavailableUntil.delete(key)
  bytes += image.data.byteLength
  cache.set(key, image)
  while (bytes > 10 * 1024 * 1024) {
    const [old, entry] = cache.entries().next().value!
    cache.delete(old)
    bytes -= entry.data.byteLength
  }
  return image
}

async function assets(needs: Set<string>, signal: AbortSignal) {
  for (const key of needs) if ((unavailableUntil.get(key) ?? 0) > performance.now()) return
  const pages = new Map<string, ImageData>()
  if (!needs.size) return pages
  const keys = needs.values()
  async function load() {
    for (const key of keys) {
      signal.throwIfAborted()
      pages.set(key, await page(key, signal))
    }
  }
  const jobs = await Promise.allSettled([load(), load()])
  if (jobs.every(job => job.status === 'fulfilled')) return pages
}

let painting: AbortController | undefined
let sketches = false
let ready: Promise<ReturnType<typeof paintWorldAtlas>>

function report(error: Error) {
  setTimeout(() => { throw error }, 0)
}

function sendOverview({ overview, center }: ReturnType<typeof paintWorldAtlas>) {
  const bitmap = overview().transferToImageBitmap()
  self.postMessage({ bitmap, step: overviewStep, ...center }, { transfer: [bitmap] })
}

self.onmessage = ({ data }: MessageEvent<MessagePort | (Tile & { zooming?: boolean }) | { seed: number, layout: WorldLayout }
  | { scars: readonly Scar[], overview: boolean } | { town: Town, overview: boolean } | 'cancel'>) => {
  if (data === 'cancel') {
    painting?.abort()
    return
  }
  if ('scars' in data || 'town' in data) {
    void ready.then(atlas => {
      if ('town' in data) atlas.rebuild(data.town)
      else if (data.scars.length) atlas.scars(data.scars)
      if (data.overview) sendOverview(atlas)
    }).catch(report)
    return
  }
  if ('seed' in data) {
    sketches = true
    for (const sketch of paintAtlasSketch(data.seed, data.layout)) self.postMessage(sketch, { transfer: [sketch.bitmap] })
    return
  }
  if (data instanceof MessagePort) {
    ready = atlas(data)
    if (sketches) void ready.then(sendOverview).catch(report)
    return
  }
  const { left, top, size } = data
  const step = tileStep(size)
  const { signal } = painting = new AbortController()
  void ready.then(async ({ prepareTile, oceanTile }) => {
    if (signal.aborted) return self.postMessage('cancelled')
    if (step >= overviewStep) {
      const bitmap = oceanTile(left, top, size / step, step).transferToImageBitmap()
      self.postMessage({ bitmap, settlements: [], incomplete: false }, { transfer: [bitmap] })
      return
    }
    const job = prepareTile(left, top, size / step, step)
    // Distant tiles never await a fetch. Yield to queued cancellations before painting trees and roads.
    if (data.zooming) await new Promise<void>(resolve => setTimeout(resolve, 0))
    const pages = await assets(job.needs, signal)
    if (signal.aborted) return self.postMessage('cancelled')
    const { canvas, ...result } = job.draw(pages)
    const bitmap = canvas.transferToImageBitmap()
    const transfer = result.depth ? [bitmap, result.depth.buffer] : [bitmap]
    for (const accent of result.accents ?? []) {
      if ('pose' in accent) transfer.push(accent.pose.changes.buffer)
    }
    self.postMessage({ ...result, bitmap, incomplete: !pages }, { transfer })
  }).catch(report)
}
