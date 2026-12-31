import { shadowReach, type TerrainShadows } from './grove-shadows.ts'
import { biomeFor } from '../content/biomes.ts'
import { footDepth, type Ridge } from '../generation/world-scenery.ts'
import { projection } from '../world.ts'
import { paint, tone, type Grain } from './contour.ts'
import type { HillColumn } from './relief.ts'
import { basalt, granite } from './rock.ts'

const shale = [0x403745, 0x554955, 0x6b5b60, 0x866e67, 0xa18472, 0xc4a485, 0xe0c699]
const scoria = [0x2d2336, 0x422c45, 0x58384e, 0x734553, 0x904f50, 0xaf6951, 0xcd865a]
const frost = [0x655b73, 0x82778b, 0x9c95a6, 0xbeb9be, 0xe2d6c6, 0xffe6bc, 0xfff1d5]
const shadedSoil = [0, 0, 1, 1]

// The foot is the only solid part. A column's projected crest can reach into
// several other tiles, so all samples (including the grain) use world coordinates.
export function paintMountains(image: ImageData, shade: TerrainShadows, ridges: readonly Ridge[],
  left: number, top: number, step: number, noise: Grain, battle: boolean) {
  const { width, height } = image
  const columns: HillColumn[] = []
  const { depth } = shade
  const right = left + width * step, bottom = top + height * step
  for (const ridge of ridges) {
    const { x, y, radius, seed, rise, lean, biome } = ridge
    const base = y * projection
    if (x - radius >= right + 2 || base - rise * 1.25 - Math.abs(lean) >= bottom) continue
    const reach = shadowReach(ridge)
    if (x + radius + reach < left || base + (Math.abs(lean) + reach) * projection < top) continue
    const stone = biomeFor(biome).battleArt.relief === 'basalt' ? basalt : granite
    const vein = stone === granite ? shale : scoria
    const phase = seed % 229
    const apex = (seed % 63 - 31) / 100
    const tilt = ((seed >>> 9) % 70 - 35) / 100
    const snow = stone === granite && rise > 435 && seed % 4 === 0
    const { first, last, cast } = shade.projectRidge(ridge, left, top, 1 / step, 0)
    for (let i = first; i < last; i++) {
      const px = left + i * step
      const u = (px - x) / radius
      const mid = base + u * lean * projection
      const ground = mid + footDepth(ridge, u) * projection
      const foot = Math.round(ground)
      const span = 1 - Math.abs((u - apex) / (1 + (u < apex ? apex : -apex)))
      const crags = .146 * noise(phase + u * 4.1, phase) + .051 * noise(u * 11, phase)
        + .021 * noise(u * 28, phase) + .009 * noise(px / 5, phase)
      const shoulder = 1 - Math.abs(u - (apex > 0 ? -.44 : .44)) * 1.65
      const mass = Math.max(span ** (.6 + (seed % 33) / 100), shoulder * (.52 + (phase % 31) / 100))
      const profile = Math.max(0, mass + crags * Math.min(1, span * 5))
      const crest = Math.round(mid - rise * profile)
      const baseRow = (foot - top) / step
      cast(i, (foot - crest) / step, baseRow, Math.ceil(baseRow))
      if (i < 0 || i >= width) continue
      const start = Math.max(0, Math.ceil((crest - top) / step))
      const end = Math.min(height, Math.ceil(baseRow))
      if (end <= start) continue
      const skirt = Math.min(56, (foot - crest) * .31, 16 + ridge.depth * .19)
        * (1 + .34 * noise(px / 41, phase) + .2 * noise(px / 13, phase))
      // Start at the skirt even outside the tile so every slice uses the first exposed rock.
      const lastRow = Math.ceil(baseRow) - 1
      let contact = Infinity, strip: HillColumn | undefined
      for (let j = lastRow; j >= start; j--) {
        const k = j * width + i
        if (j < end && depth[k] > contact) continue
        const py = top + j * step
        const h = (mid - py) / rise
        const cut = (u - apex - tilt * (1 - h)) / (1.32 - h * .62) + .046 * noise(px / 71, py / 111)
        const face = noise(cut * 5 + phase, phase + h * 1.4)
        const distance = foot - py
        if (distance < skirt && step <= 16) {
          const patch = noise(px / 24 + phase, py / 13) * .27 + noise(px / 6, py / 4) * .2
          const riseAtFoot = distance / skirt
          const cover = riseAtFoot + (patch + face * .13) * 4 * riseAtFoot * (1 - riseAtFoot)
          if (cover <= .45) {
            if (j < end) shade.stamp(i, j, shadedSoil, 1)
            strip = undefined
            continue
          }
        }
        if (contact === Infinity) {
          contact = Math.fround(ground - (lastRow - j) * step)
          if (j >= end) {
            j = end
            continue
          }
          if (depth[k] > contact) continue
        }
        depth[k] = contact
        if (battle) {
          if (!strip) {
            strip = { x: i - width / 2, top: j - height / 2, bottom: j + 1 - height / 2, base: contact - top - height / 2 }
            columns.push(strip)
          } else strip.top = j - height / 2
        }
        const t = (py - crest) / (foot - crest)
        const rough = noise(px / 23, py / 33) * .32 + noise(px / 7, py / 9) * .12
        const flute = noise(cut * 14 + phase, h * 2)
        const sun = Math.max(-1, Math.min(1, .4 - cut * 4 + face))
        const rim = Math.max(0, 1 - t * 5)
        const light = 2.74 + sun * 1.12 + face * 1.26 + flute * .83 + rough * 1.4
          + rim * (2.1 + sun * .8) - t * 1.04 + Math.max(0, t - .8) * (4 + 3 * rough)
        const cap = snow && h + face * .17 + flute * .08 + rough * .16 > .72
        const palette = cap ? frost : face + rough + flute * .32 < -.27 ? vein : stone
        const ink = light < 1 ? .56 + .48 * light + .37 * flute + rough : light
        paint(image, i, j, tone(palette, ink + (cap ? 1 : 0)))
      }
    }
  }
  return columns
}
