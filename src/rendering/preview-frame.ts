import { biomeFor } from '../content/biomes.ts'
import { interpolate } from '../contour.ts'
import type { Kingdom } from '../generation/campaign.ts'
import type { AtlasBounds } from '../input/atlas.ts'
import { random } from '../random.ts'
import { atlasGroundRegion } from './atlas-ground.ts'
import { grain, paint, tone } from './contour.ts'
import { ash } from './inferno.ts'
import { obstacleRows, treeTile } from './landscape.ts'
import { liquidPainters } from './relief.ts'
import { basalt, granite } from './rock.ts'
import { landscapeY } from './sheet.ts'

const surfaces = {
  meadow: { grass: [0x587836, 0x6a9140, 0x7ca647, 0x8abc4e, 0x99c353, 0xaac359],
    road: [0x85623e, 0xab814b, 0xc4995a, 0xdcae62, 0xe7bd74], rock: granite },
  cinders: { grass: ash, road: [0x523843, 0x6b474a, 0x875653, 0xa97056, 0xbb825f], rock: basalt },
}
export const approachRadius = 4.25
const pixelBudget = 2_000_000
const maxSide = 2048

export function previewRaster(area: AtlasBounds, nativeScale: number) {
  const width = area.right - area.left, height = area.bottom - area.top
  const scale = Math.max(nativeScale, width / (maxSide - 2), height / (maxSide - 2),
    Math.sqrt(width * height / (pixelBudget - 4 * maxSide)))
  const left = Math.floor(area.left / scale) * scale, top = Math.floor(area.top / scale) * scale
  const cols = Math.ceil((area.right - left) / scale), rows = Math.ceil((area.bottom - top) / scale)
  return { scale, cols, rows, area: { left, top, right: left + cols * scale, bottom: top + rows * scale } }
}

function channel(a: number, b: number, amount: number, shift: number) {
  const start = a >> shift & 255, end = b >> shift & 255
  return Math.round(start + (end - start) * amount) << shift
}

function tint(a: number, b: number, amount: number) {
  if (amount <= 0) return a
  if (amount >= 1) return b
  return channel(a, b, amount, 16) | channel(a, b, amount, 8) | channel(a, b, amount, 0)
}

export function paintPreviewFrame(world: Kingdom, requested: AtlasBounds, nativeScale: number, sheet: ImageBitmap) {
  const { scale, cols, rows, area } = previewRaster(requested, nativeScale)
  const { left, top, right, bottom } = area
  const noise = grain(world.seed)
  const ground = atlasGroundRegion(world, noise, Math.floor(left) - 8, Math.floor(top) - 8,
    Math.ceil(right - left) + 18, Math.ceil(bottom - top) + 18)
  const bands = world.bands.map(({ heatAbove, atlas }) => ({ heatAbove, palette: surfaces[atlas.surface] }))
  function material(layer: keyof typeof surfaces.meadow, value: number, heat: number) {
    let color = tone(bands[0].palette[layer], value)
    for (let i = 1; i < bands.length; i++) {
      const { heatAbove, palette } = bands[i]
      const mix = .5 + 2.4 * (heat - heatAbove)
      if (mix > 0) color = tint(color, tone(palette[layer], value), mix)
    }
    return color
  }
  const canvas = new OffscreenCanvas(cols, rows)
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(cols, rows)
  const originX = Math.round(left / scale), originY = Math.round(top / scale)
  for (let j = 0; j < rows; j++) {
    const y = top + (j + .5) * scale, py = originY + j, iy = Math.floor(y)
    for (let i = 0; i < cols; i++) {
      const x = left + (i + .5) * scale, px = originX + i, ix = Math.floor(x)
      const wet = interpolate(x, y, ground.wetness)
      if (wet > 0) {
        const height = wet * 105
        const bank = ground.wetness(ix, iy - 1) * 55
        const liquid = liquidPainters[ground.lava(Math.round(x), Math.round(y)) ? 'lava' : 'water']
        paint(image, i, j, liquid(px, py, height, bank, noise))
        continue
      }
      const grit = noise(px, py)
      const patch = .7 * noise(px / 28, py / 21) + .55 * noise(px / 9, py / 7) + .43 * grit
      const heat = interpolate(x, y, ground.warmth)
      const distance = interpolate(x, y, ground.roadDistance)
      const roadEdge = distance + .35 * patch
      if (roadEdge < approachRadius) {
        const value = 2.95 + patch - roadEdge * .23
        paint(image, i, j, material('road', value, heat))
        continue
      }
      const hill = interpolate(x, y, ground.rise)
      const slope = ground.rise(ix + 1, iy + 1) - ground.rise(ix - 1, iy - 1)
      const light = Math.max(-1.6, Math.min(1.6, .75 * slope))
      const woods = Math.max(0, interpolate(x, y, ground.forest))
      const value = 3.2 + patch + light - woods * 1.4
      const turf = material('grass', value, heat)
      const exposed = Math.max(0, Math.min(1, (hill - 15 + patch * 4) / 11)) * Math.min(1, Math.abs(slope) / 2)
      const color = exposed > 0
        ? tint(turf, material('rock', 3.3 + light + patch, heat), exposed)
        : turf
      paint(image, i, j, color)
    }
  }
  ctx.putImageData(image, 0, 0)
  drawWoodland(ctx, sheet, ground, area, scale, nativeScale, world.seed)
  return { canvas, area, scale }
}

function drawWoodland(ctx: OffscreenCanvasRenderingContext2D, sheet: ImageBitmap, ground: ReturnType<typeof atlasGroundRegion>,
  { left, top, right, bottom }: AtlasBounds, scale: number, nativeScale: number, seed: number) {
  const step = 5
  const { width, height, top: crown } = treeTile
  const ratio = nativeScale / scale
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = '#28302d45'
  for (let row = Math.floor((top - 4) / step); row * step < bottom + 7; row++) {
    const trees = []
    for (let col = Math.floor((left - 4) / step); col * step < right + 4; col++) {
      const roll = random(seed ^ Math.imul(col, 73856093) ^ Math.imul(row, 19349663))
      const x = col * step + roll(step), y = row * step + roll(step)
      if (ground.wetness(x, y) > -.04 || ground.roadDistance(x, y) < 6
        || ground.forest(x, y) < .16 + roll(18) / 100 || ground.rise(x, y) > 22) continue
      const { battleArt: { obstacle } } = biomeFor(ground.biome(x, y))
      trees.push({ x, y, u: roll(30) * width, v: landscapeY + obstacleRows[obstacle] })
    }
    for (const { x, y, u, v } of trees.sort((a, b) => a.y - b.y)) {
      const px = Math.round((x - left) / scale), py = Math.round((y - top) / scale)
      ctx.beginPath()
      ctx.ellipse(px + 7 * ratio, py + 1, 13 * ratio, 5 * ratio, 0, 0, 2 * Math.PI)
      ctx.fill()
      ctx.drawImage(sheet, u, v, width, height, px - width * ratio / 2, py - crown * ratio, width * ratio, height * ratio)
    }
  }
}
