import { atlasTileSize, type Tile } from './atlas-tiles.ts'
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

let planner: MessagePort
let ready: Promise<ReturnType<typeof paintWorldAtlas>> | undefined
self.onmessage = ({ data }: MessageEvent<MessagePort | Tile | number>) => {
  if (typeof data === 'number') {
    for (const sketch of paintAtlasSketch(data)) self.postMessage(sketch, { transfer: [sketch.bitmap] })
    return
  }
  if (data instanceof MessagePort) {
    planner = data
    return
  }
  const { left, top, size } = data
  const resolution = size <= 8 * atlasTileSize ? 256 : 128
  ready ??= atlas(planner)
  void ready.then(paint => {
    const { canvas, settlements } = paint(left, top, resolution, size / resolution)
    const bitmap = canvas.transferToImageBitmap()
    self.postMessage({ bitmap, settlements }, { transfer: [bitmap] })
  }).catch(error => {
    setTimeout(() => { throw error }, 0)
  })
}
