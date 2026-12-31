import { affectedLand, type Footprint } from '../generation/impact-terrain.ts'
import { touches } from '../generation/scars.ts'
import { projection } from '../world-core.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { paint, tone, type Grain } from './contour.ts'

const lake = [0x102944, 0x143858, 0x164966, 0x175e79, 0x1e8193, 0x31a7a5, 0x64cec1, 0xc3f0d7]
const basalt = [0x18131c, 0x251d28, 0x352632, 0x48313a, 0x6a4440, 0x8e5842, 0xb4784b, 0xe7a869]
const glass = [0x090917, 0x151329, 0x232040, 0x30294b, 0x494171, 0x6c5a84, 0xa986bc, 0xdec7e4]
const embers = [0x4c1a21, 0x96251b, 0xd8401f, 0xff8126, 0xffc545]

function color(area: Footprint, x: number, y: number, step: number, noise: Grain) {
  const dx = x - area.x, dy = y - area.y
  let edge = area.radius - Math.sqrt(dx * dx + dy * dy)
  for (const island of area.islands) {
    edge = Math.min(edge, Math.sqrt((island.x - x) ** 2 + (island.y - y) ** 2) - island.radius)
  }
  const broad = noise(x / 91, y / 68)
  const fine = step <= 8 ? noise(x / 7, y / 5) : 0
  if (area.spell === 'moonfall') {
    const crest = noise(x / 40, y / 9) + (step <= 4 ? .8 * noise(x / 8, y / 1.8) : 0)
    const shallows = Math.max(0, 1 - edge / (.18 * area.radius))
    const wash = Math.max(5, step / 2)
    if (edge < wash + 3 * fine) return lake[7]
    if (edge < 3 * wash + 6 * broad + 2 * fine) return lake[5]
    return tone(lake, 1.2 + 4.7 * shallows + broad + .6 * crest + (crest > 1.14 ? 1.8 : 0))
  }

  let depth = edge / area.radius
  let light = (dx + dy) / area.radius
  if (area.spell === 'armageddon') {
    // One meteor per skewed cell. Keep its radius below half the pitch.
    const spacing = area.radius * .43
    const u = dx / spacing, v = dy / spacing
    const row = Math.round(v), col = Math.round(u - row * .5)
    const a = u - col - row * .5 - .14 * noise(col, row)
    const b = v - row - .14 * noise(col + 7, row)
    const size = .29 + .09 * noise(row, col + 19)
    depth = Math.min(1 - Math.sqrt(a * a + b * b) / size, depth * 6)
    if (depth < 0) return tone(basalt, 3.2 + broad * 1.5 + fine)
    light = (a + b) / size
  }
  const worn = depth + broad * .024 + fine * .012
  const rim = Math.max(0, 1 - Math.abs(worn - .09) / .12)
  const stratum = noise(x / 22, y / 16)
  const rift = Math.abs(stratum + broad * .5)
  if (area.spell !== 'blackHole' && worn > .2 && rift < .035 + .08 * worn)
    return tone(embers, 1.9 + fine + 1.2 * worn - 9 * rift)
  const palette = area.spell === 'blackHole' ? glass : basalt
  return tone(palette, 2.4 - 2 * worn + 3 * rim + 1.4 * light + .85 * broad + .6 * fine + stratum)
}

export function lastCoveringImpact(areas: readonly Footprint[], left: number, top: number, right: number, bottom: number) {
  return areas.findLastIndex(area => Math.max((left - area.x) ** 2, (right - area.x) ** 2)
    + Math.max((top - area.y) ** 2, (bottom - area.y) ** 2) <= area.radius ** 2
    && !area.islands.some(island => touches(island, left, top, right, bottom)))
}

export function paintImpacts(canvas: OffscreenCanvas, areas: readonly Footprint[], left: number, top: number,
  step: number, noise: Grain, depth?: Float32Array) {
  if (!areas.length) return
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')!
  const image = ctx.getImageData(0, 0, width, height)
  const scale = Math.min(1, step)
  const offset = worldTileApron * (1 - scale)
  const stride = (width - 2 * worldTileApron) * scale + 2 * worldTileApron
  for (const area of areas) {
    const first = Math.max(0, Math.ceil((area.x - area.radius - left) / step))
    const last = Math.min(width - 1, Math.floor((area.x + area.radius - left) / step))
    const start = Math.max(0, Math.ceil(((area.y - area.radius) * projection - top) / step))
    const end = Math.min(height - 1, Math.floor(((area.y + area.radius) * projection - top) / step))
    for (let j = start; j <= end; j++) {
      const y = (top + j * step) / projection
      const row = (offset + Math.floor(j * scale)) * stride
      for (let i = first; i <= last; i++) {
        const x = left + i * step
        if (!affectedLand(area, x, y, 0)) continue
        paint(image, i, j, color(area, x, y, step, noise))
        image.data[(j * width + i) * 4 + 3] = 255
        if (depth) depth[row + offset + Math.floor(i * scale)] = -Infinity
      }
    }
  }
  ctx.putImageData(image, 0, 0)
}
