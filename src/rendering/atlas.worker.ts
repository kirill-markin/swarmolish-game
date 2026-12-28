import { biomeFor, type BiomeProfile } from '../content/biomes.ts'
import type { CampaignLayout } from '../generation/campaign-base.ts'
import { createKingdom } from '../generation/campaign.ts'
import { atlasTileSize, type Tile } from './atlas-tiles.ts'
import { atlasGround, fringe, maxRise, regionalGround } from './atlas-ground.ts'
import { grain, paint } from './contour.ts'
import { paintPine } from './foliage.ts'
import { brushes, random } from './pixels.ts'

function scenery(size: number, art: BiomeProfile['atlas']['scenery'], lean: number) {
  const sprite = new OffscreenCanvas(24, 26)
  const ctx = sprite.getContext('2d')
  if (!ctx) throw new Error('World map requires an OffscreenCanvas 2D context')
  const brush = brushes(ctx)
  const { box, oval } = brush
  oval(15, 23, size + 1, 2, '#29273155')
  oval(13, 23, size - 1, 1, '#26243488')
  if (art === 'spire') {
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
    paintPine(brush, 12, 23, size, lean)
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

function painter(seed: number, layout: CampaignLayout) {
  const world = createKingdom(seed, layout)
  const noise = grain(seed)
  let spritesByArt: Record<BiomeProfile['atlas']['scenery'], ImageData[]> | undefined
  return (tile: Tile) => {
    const { left, top, size } = tile
    const resolution = size > atlasTileSize ? 128 : size
    const canvas = new OffscreenCanvas(resolution, resolution)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('World map requires an OffscreenCanvas 2D context')
    if (size > atlasTileSize) {
      const step = size / resolution
      const color = regionalGround(world, noise, step)
      const image = ctx.createImageData(resolution, resolution)
      for (let j = 0; j < resolution; j++) {
        for (let i = 0; i < resolution; i++) paint(image, i, j, color(left + (i + .5) * step, top + (j + .5) * step))
      }
      ctx.putImageData(image, 0, 0)
      return canvas.transferToImageBitmap()
    }
    spritesByArt ??= {
      pine: [4, 5, 6, 7].flatMap(size => [-1, 1].map(lean => scenery(size, 'pine', lean))),
      spire: [3, 4, 5, 6].map(size => scenery(size, 'spire', 0)),
    }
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
        const sprites = spritesByArt[biomeFor(ground.biome(px, py)).atlas.scenery]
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
self.onmessage = ({ data }: MessageEvent<{ seed: number, layout: CampaignLayout } | Tile>) => {
  if ('seed' in data) {
    paintTile = painter(data.seed, data.layout)
    return
  }
  const bitmap = paintTile(data)
  self.postMessage(bitmap, { transfer: [bitmap] })
}
