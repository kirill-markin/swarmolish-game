import { overviewStep, tileStep, type Tile } from './atlas-tiles.ts'
import type { WorldLayout } from '../generation/campaign-base.ts'
import type { AtlasPlan } from '../generation/world-network.ts'
import { paintAtlasSketch, paintWorldAtlas } from './world-ground.ts'
import groves from '../generated/groves.webp'

async function atlas(port: MessagePort) {
  const plan = new Promise<AtlasPlan>((resolve, reject) => {
    port.onmessageerror = () => reject(new Error('Cannot read the terrain plan from the world planner.'))
    port.onmessage = ({ data }: MessageEvent<AtlasPlan>) => {
      port.close()
      resolve(data)
    }
  })
  const response = await fetch(groves)
  if (!response.ok) throw new Error(`Cannot load grove sprites: HTTP ${response.status}`)
  const bitmap = await createImageBitmap(await response.blob())
  const { width, height } = bitmap
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return paintWorldAtlas(await plan, ctx.getImageData(0, 0, width, height))
}

let sketches = false
let ready: Promise<ReturnType<typeof paintWorldAtlas>>

function report(error: Error) {
  setTimeout(() => { throw error }, 0)
}

self.onmessage = ({ data }: MessageEvent<MessagePort | Tile | { seed: number, layout: WorldLayout }>) => {
  if ('seed' in data) {
    sketches = true
    for (const sketch of paintAtlasSketch(data.seed, data.layout)) self.postMessage(sketch, { transfer: [sketch.bitmap] })
    return
  }
  if (data instanceof MessagePort) {
    ready = atlas(data)
    if (sketches) void ready.then(({ overview, center }) => {
      const bitmap = overview().transferToImageBitmap()
      self.postMessage({ bitmap, step: overviewStep, ...center }, { transfer: [bitmap] })
    }).catch(report)
    return
  }
  const { left, top, size } = data
  const step = tileStep(size)
  void ready.then(({ tile }) => {
    const { canvas, settlements, depth } = tile(left, top, size / step, step)
    const bitmap = canvas.transferToImageBitmap()
    self.postMessage({ bitmap, settlements, depth }, { transfer: depth ? [bitmap, depth.buffer] : [bitmap] })
  }).catch(report)
}
