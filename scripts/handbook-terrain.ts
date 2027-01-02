import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import { biomeId } from '../src/content/biomes.ts'
import { ground } from '../src/content/ground.ts'
import { terrainSize, terrainSurfaces } from '../src/handbook-terrain.ts'
import { grain, paint, tone } from '../src/rendering/contour.ts'
import { paintGroundRelief } from '../src/rendering/ground-relief.ts'
import { terrainShadows } from '../src/rendering/grove-shadows.ts'
import { ash, basaltFace } from '../src/rendering/inferno.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { liquidPainters } from '../src/rendering/relief.ts'
import { roadColor } from '../src/rendering/road-surface.ts'
import { surface } from '../src/rendering/surface.ts'
import { paintMountains } from '../src/rendering/world-ridges.ts'
import { projection } from '../src/world-core.ts'

type Surface = typeof terrainSurfaces[number]
const grass = [0x608338, 0x79a541, 0x8db748, 0xa5cc53, 0xc3de74]
const stone = [0x412f39, 0x593b3b, 0x73473e, 0x8e5541, 0xa86847, 0xbe8050, 0xd69c5f, 0xe9b86d]
const road = [{ a: { x: -40, y: 40 }, b: { x: 40, y: -40 }, surface: 'dirt', bridge: false, radius: 17 }] as const
const noise = grain(417)
const center = terrainSize / 2
const radius = center - 4

function elevation(kind: Surface, x: number, y: number) {
  const across = x + y
  const edge = noise(x / 8, y / 9) * 4 + noise(x / 3, y / 4) * 1.5
  switch (kind) {
    case ground.high: return Math.abs(x) + Math.abs(y) < 33 + edge ? 20 : 0
    case ground.cliff: return across < -5 + edge ? 30 : 0
    case ground.ravine: return Math.abs(across + edge) < 16 ? -12 : 0
    case ground.slope: return Math.round(Math.max(0, Math.min(24, 12 - across * .36)))
    default: return 0
  }
}

function cover(kind: Surface, x: number, py: number, height: number) {
  const y = py / projection
  const patch = noise(x / 14, py / 8)
  const grit = noise(x / 3, py / 2)
  const light = 2.45 + patch * 1.25 + grit * .66 + noise(x, py) * .28
  if (kind === ground.ash) return tone(ash, light)
  if (kind === ground.water || kind === ground.lava) {
    const depth = 22 - Math.abs(x + y + patch * 5) * .67 + grit * 1.3
    const water = kind === ground.water
    if (depth > 0) return liquidPainters[water ? 'water' : 'lava'](x, py, depth, x + y < 0 ? -1 : 1, noise)
    if (!water) return tone(basaltFace, light + 1)
    if (depth > -4) return tone(stone, light + 4)
  }
  if (kind === 'road') {
    const color = roadColor(x, y, py, 1, road, -10, grit * .5, patch, noise)
    if (color === 'verge') return tone(stone, light + 1)
    if (color !== undefined) return color
  }
  if (height < 0) return 0x2d2332
  if ((kind === ground.high || kind === ground.cliff) && !height && elevation(kind, x - 7, y - 7)) {
    return tone(grass, light - 2)
  }
  if (kind === ground.slope && height > 0 && height < 24) return tone(grass, light - .65)
  return tone(grass, light + height / 30)
}

function miniature(kind: Surface) {
  const { ctx } = pixels(terrainSize, terrainSize)
  const image = ctx.createImageData(terrainSize, terrainSize)
  const volcanic = kind === ground.ash || kind === ground.lava
  const thickness = kind === ground.ravine ? 18 : 10
  const rise = kind === ground.mountain ? 48 : kind === ground.high ? 12 : elevation(kind, 0, -40)
  const base = center + (rise - thickness) / 2
  // Sweep from the back to the front, exposing the cut face wherever the next step drops.
  for (let x = -radius; x < radius; x++) {
    const half = Math.ceil((radius - Math.abs(x + .5)) * projection)
    for (let py = -half; py < half; py++) {
      const height = elevation(kind, x, py / projection)
      const top = base + py - height
      const front = py === half - 1
      const drop = height + (front ? thickness : 1 - elevation(kind, x, (py + 1) / projection))
      const color = cover(kind, x, py, height)
      paint(image, x + center, top, color)
      const lip = kind === ground.slope && !front ? drop : Math.round(2 + noise(x / 3, py) * 1.2)
      const sunlit = x < 0 && (front || kind === ground.high)
      for (let j = 1; j < drop; j++) {
        const folds = noise(x / 5, j / 4) + noise(x / 9, j / 14)
        const light = (sunlit ? 4.9 : 3.2) + folds * 1.2 - j / drop * 1.8
        const rock = tone(volcanic ? basaltFace : stone, light - (j === lip ? 1.8 : 0))
        paint(image, x + center, top + j, j < lip ? color : rock)
      }
    }
  }
  if (kind === ground.ash) {
    paintGroundRelief(image, 90 - center, 102 - base, 1, 36, noise, () => surface.ash,
      (i, j) => Math.abs(i - center) + Math.abs(j - base) / projection < radius ? surface.ash : 0)
  }
  if (kind === ground.mountain) {
    const shade = terrainShadows(image)
    const summit = { x: 0, y: 0, radius: 400, rise: 480, depth: 220, lean: 0, seed: 84, biome: biomeId.grassland }
    paintMountains(image, shade, [summit], -center * 10, -base * 10, 10, noise, false)
    shade.apply()
  }
  return { image, base }
}

const patches: Partial<Record<Surface, [x: number, y: number, tile: number, size: number][]>> = {
  [ground.grass]: [[8, -20, 0, 29], [-24, -4, 5, 28], [0, 8, 6, 32], [26, 6, 1, 20], [-8, 30, 4, 23]],
  [ground.high]: [[-10, -5, 6, 21], [11, 6, 4, 18]],
  [ground.slope]: [[-18, -20, 1, 21], [20, 18, 3, 21]],
  [ground.cliff]: [[-22, -4, 0, 20], [28, 4, 8, 25]],
  [ground.ravine]: [[-20, -8, 3, 19], [19, 12, 8, 23]],
  road: [[-14, -17, 4, 21], [20, 12, 6, 25]],
}

export async function handbookTerrain(): Promise<OffscreenCanvas> {
  const sheet = await loadImage(fileURLToPath(new URL('../art/environment/meadow-4.webp', import.meta.url)))
  const { canvas, ctx } = pixels(terrainSize * terrainSurfaces.length, terrainSize)
  const cell = sheet.width / 4
  for (const [index, kind] of terrainSurfaces.entries()) {
    const { image, base } = miniature(kind)
    const left = index * terrainSize
    ctx.putImageData(image, left, 0)
    for (const [x, y, tile, size] of patches[kind] ?? []) {
      const top = base + Math.round(y * projection) - elevation(kind, x, y)
      ctx.drawImage(sheet as unknown as CanvasImageSource, tile % 4 * cell, Math.floor(tile / 4) * cell, cell, cell,
        left + center + x - Math.round(size / 2), top - Math.round(size * .83), size, size)
    }
  }
  return canvas
}
