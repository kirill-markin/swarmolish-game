import { atlasTileSize, type Tile } from './atlas-tiles.ts'
import type { AtlasSource } from './atlas.ts'
import { paintWorldAtlas } from './world-ground.ts'
import groves from '../generated/groves.webp'

async function atlas(source: AtlasSource) {
  const response = await fetch(groves)
  if (!response.ok) throw new Error(`Cannot load grove sprites: HTTP ${response.status}`)
  const bitmap = await createImageBitmap(await response.blob())
  const { width, height } = bitmap
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return paintWorldAtlas(source, ctx.getImageData(0, 0, width, height))
}

let ready: Promise<ReturnType<typeof paintWorldAtlas>>
self.onmessage = ({ data }: MessageEvent<AtlasSource | Tile>) => {
  if ('seed' in data) {
    ready = atlas(data)
    return
  }
  const { left, top, size } = data
  const resolution = size <= 8 * atlasTileSize ? 256 : 128
  void ready.then(paint => {
    const { canvas, settlements } = paint(left, top, resolution, size / resolution)
    const bitmap = canvas.transferToImageBitmap()
    self.postMessage({ bitmap, settlements }, { transfer: [bitmap] })
  }).catch(error => {
    setTimeout(() => { throw error }, 0)
  })
}
