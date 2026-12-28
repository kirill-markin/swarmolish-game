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
  oval(15, 23, size + 1, 2, '#29273155')
  oval(13, 23, size - 1, 1, '#26243488')
  if (inferno) {
    for (const [x, h] of [[15, size + 3], [8, size + 1], [11, size * 2 + 1]]) {
      for (let i = 0; i < h; i++) {
        const w = 1 + Math.floor(i / 4)
        const y = 24 - h + i
        box(x - w, y, w * 2 + 1, 1, '#49323f')
        box(x - w, y, w, 1, i < h / 3 ? '#d38c63' : i % 4 === 2 ? '#a46554' : '#86504c')
        if (w > 2) box(x + 1, y, 1, 1, '#61414b')
      }
    }
  } else {
    box(10, 17, 4, 7, '#4b3b34')
    box(10, 17, 2, 6, '#997353')
    for (let tier = 0; tier < 3; tier++) {
      const base = 21 - Math.round(tier * size * .72)
      const h = size + 4 - tier
      const radius = size - tier - 1
      for (let i = 0; i < h; i++) {
        const y = base - h + i
        const w = Math.round(radius * Math.sin(i / (h - 1) * 2.26))
        const left = 11 - w - Number(i % 3 === 1 && i > 2)
        const right = 12 + w - Number(i % 3 === 0)
        const ridge = 11 + Number(i > h / 2)
        const underside = i >= h - 2
        box(left, y, right - left + 1, 1, underside ? '#253d35' : '#335443')
        if (underside) {
          box(left + 1, y, Math.max(1, w - 1), 1, '#3a5841')
        } else {
          box(left, y, ridge - left + 1, 1, i % 3 === 1 ? '#79994d' : '#658749')
          if (w > 2) {
            box(left + 1, y, 2, 1, '#8eab57')
            box(ridge + 1, y, w - 1, 1, i % 3 === 0 ? '#4e7348' : '#43664a')
          }
        }
      }
    }
  }
  return ctx.getImageData(0, 0, sprite.width, sprite.height)
}

function drawScenery(image: ImageData, depth: Int16Array, sprite: ImageData, x: number, y: number, base: number) {
  for (let j = Math.max(0, -y); j < Math.min(sprite.height, image.height - y); j++) {
    for (let i = Math.max(0, -x); i < Math.min(sprite.width, image.width - x); i++) {
      const dest = (y + j) * image.width + x + i
      const source = (j * sprite.width + i) * 4
      const alpha = sprite.data[source + 3] / 255
      if (depth[dest] > base || !alpha) continue
      for (let c = 0; c < 3; c++) {
        const pixel = dest * 4 + c
        image.data[pixel] += (sprite.data[source + c] - image.data[pixel]) * alpha
      }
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
      let previous = -4
      for (let j = -3; j < size + maxRise; j++) {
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
        if (ground.forest(px, py) < .13 + roll(15) / 100 || !roll(4)) continue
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
