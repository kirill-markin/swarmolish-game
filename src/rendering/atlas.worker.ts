import { createKingdom } from '../generation/campaign.ts'
import type { Tile } from './atlas.ts'
import { atlasGround, fringe, maxRise } from './atlas-ground.ts'
import { grain, paint } from './contour.ts'
import { brushes, random } from './pixels.ts'

function scenery(size: number, inferno: boolean) {
  const sprite = new OffscreenCanvas(24, 26)
  const ctx = sprite.getContext('2d')
  if (!ctx) throw new Error('World map requires an OffscreenCanvas 2D context')
  const { box, oval } = brushes(ctx)
  oval(14, 23, size + 2, 2, inferno ? '#50303c' : '#4b623a')
  if (inferno) {
    for (let i = 0; i < size * 2; i++) {
      const w = Math.floor(i / 3)
      const y = 24 - size * 2 + i
      box(11 - w, y, w * 2 + 1, 1, '#47303a')
      box(11 - w, y, w + 1, 1, i < size ? '#ce7652' : '#925044')
    }
  } else {
    box(11, 18, 3, 6, '#63503a')
    for (let i = 0; i < size * 2; i++) {
      const w = Math.floor(i / 2) + (i % 4 === 3 ? 1 : 0)
      const y = 21 - size * 2 + i
      box(12 - w, y, 2 * w + 1, 2, '#25473b')
      box(12 - w, y, w + 1, 1, i % 4 === 0 ? '#859f4d' : '#477448')
    }
  }
  return ctx.getImageData(0, 0, sprite.width, sprite.height)
}

function drawScenery(image: ImageData, depth: Int16Array, sprite: ImageData, x: number, y: number, base: number) {
  for (let j = Math.max(0, -y); j < Math.min(sprite.height, image.height - y); j++) {
    for (let i = Math.max(0, -x); i < Math.min(sprite.width, image.width - x); i++) {
      const dest = (y + j) * image.width + x + i
      const source = (j * sprite.width + i) * 4
      if (depth[dest] > base || !sprite.data[source + 3]) continue
      image.data[dest * 4] = sprite.data[source]
      image.data[dest * 4 + 1] = sprite.data[source + 1]
      image.data[dest * 4 + 2] = sprite.data[source + 2]
    }
  }
}

function painter(seed: number) {
  const world = createKingdom(seed)
  const noise = grain(seed)
  const pines = [4, 5, 6, 7].map(size => scenery(size, false))
  const spires = [3, 4, 5, 6].map(size => scenery(size, true))
  return (tile: Tile) => {
    const { left, top, size } = tile
    const canvas = new OffscreenCanvas(size, size)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('World map requires an OffscreenCanvas 2D context')
    const ground = atlasGround(world, noise, tile)
    const image = ctx.createImageData(size, size)
    const depth = new Int16Array(size * size)
    // Scan from back to front and join adjacent height samples into a continuous surface.
    for (let i = 0; i < size; i++) {
      const x = left + i
      let previous = -1
      for (let j = 0; j < size + maxRise; j++) {
        const y = top + j
        const row = j - Math.round(ground.rise(x, y))
        const first = Math.max(0, Math.min(row, previous + 1))
        const last = Math.min(size - 1, Math.max(row, previous))
        if (first <= last) {
          const color = ground.color(x, y)
          for (let k = first; k <= last; k++) {
            paint(image, i, k, color)
            depth[k * size + i] = j
          }
        }
        previous = row
      }
    }
    for (let y = Math.floor((top - 3) / 8) * 8; y < top + size + maxRise + fringe - 8; y += 8) {
      const plants = []
      for (let x = Math.floor((left - 12) / 8) * 8; x < left + size + 12; x += 8) {
        const roll = random(seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
        const px = x + roll(8), py = y + roll(8)
        if (py < top - 3 || !ground.dry(px, py) || !ground.open(px, py) || ground.rise(px, py) > 15) continue
        if (noise(px / 34 + 75, py / 29) < .14 || !roll(4)) continue
        const sprites = ground.inferno(px, py) ? spires : pines
        plants.push({ px, py, sprite: sprites[roll(sprites.length)] })
      }
      for (const { px, py, sprite } of plants.sort((a, b) => a.py - b.py)) {
        const base = py - top
        drawScenery(image, depth, sprite, px - left - 12, base - Math.round(ground.rise(px, py)) - 23, base)
      }
    }
    ctx.putImageData(image, 0, 0)
    return canvas.transferToImageBitmap()
  }
}

let paintTile: ReturnType<typeof painter>
self.onmessage = ({ data }: MessageEvent<number | Tile>) => {
  if (typeof data === 'number') {
    paintTile = painter(data)
    return
  }
  const bitmap = paintTile(data)
  self.postMessage(bitmap, { transfer: [bitmap] })
}
