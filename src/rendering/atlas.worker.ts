import { overviewStep, tileStep, type Tile } from './atlas-tiles.ts'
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

let releasePatches: ReturnType<typeof setTimeout> | undefined
let sketches = false
let ready: Promise<ReturnType<typeof paintWorldAtlas>>

function report(error: Error) {
  setTimeout(() => { throw error }, 0)
}

self.onmessage = ({ data }: MessageEvent<MessagePort | Tile | number>) => {
  if (typeof data === 'number') {
    sketches = true
    for (const sketch of paintAtlasSketch(data)) self.postMessage(sketch, { transfer: [sketch.bitmap] })
    return
  }
  if (data instanceof MessagePort) {
    ready = atlas(data)
    if (sketches) void ready.then(({ overview }) => {
      const bitmap = overview().transferToImageBitmap()
      self.postMessage({ bitmap, step: overviewStep }, { transfer: [bitmap] })
    }).catch(report)
    return
  }
  const { left, top, size } = data
  const step = tileStep(size)
  void ready.then(({ tile, clearPatches }) => {
    const { canvas, settlements, depth, points } = tile(left, top, size / step, step)
    const bitmap = canvas.transferToImageBitmap()
    const transfer: Transferable[] = [bitmap]
    if (depth) transfer.push(depth.buffer)
    if (points) {
      transfer.push(points.buffer)
      clearTimeout(releasePatches)
      releasePatches = setTimeout(clearPatches, 5000)
    }
    self.postMessage({ bitmap, settlements, depth, points }, { transfer })
  }).catch(report)
}
