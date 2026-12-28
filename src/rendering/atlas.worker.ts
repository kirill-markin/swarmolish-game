import { atlasTileSize, type Tile } from './atlas-tiles.ts'
import type { AtlasSource } from './atlas.ts'
import { paintWorldAtlas } from './world-ground.ts'

let paint: ReturnType<typeof paintWorldAtlas>
self.onmessage = ({ data }: MessageEvent<AtlasSource | Tile>) => {
  if ('seed' in data) {
    paint = paintWorldAtlas(data)
    return
  }
  const { left, top, size } = data
  const resolution = size <= 8 * atlasTileSize ? 256 : 128
  const { canvas, settlements } = paint(left, top, resolution, size / resolution)
  const bitmap = canvas.transferToImageBitmap()
  self.postMessage({ bitmap, settlements }, { transfer: [bitmap] })
}
