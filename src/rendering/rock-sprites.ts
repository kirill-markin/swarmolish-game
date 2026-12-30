import { mix } from '../generation/campaign-base.ts'
import { footDepth, type Ridge } from '../generation/world-scenery.ts'
import { biomeId } from '../content/biomes.ts'
import { tone } from './contour.ts'
import { projection } from '../world-core.ts'

const rgba = (color: number) => 0xff000000 | (color & 255) << 16 | color & 0xff00 | color >> 16
const granite = [0x3e3542, 0x4a3e4c, 0x594954, 0x6a565b, 0x7d6361, 0x927269, 0xac8775, 0xc49b7f, 0xdbb58f, 0xe5ca9d].map(rgba)
const basalt = [0x291e32, 0x39263a, 0x482e43, 0x58384a, 0x663946, 0x73404a, 0x84454c, 0x96534b, 0xa35944, 0xb0674b].map(rgba)
const snow = [0x655b73, 0x82778b, 0x9c95a6, 0xbeb9be, 0xe2d6c6, 0xffe6bc, 0xfff1d5].map(rgba)
type Part = { frame: number, x: number, width: number, height: number, setback: number }

// Keep the sun on the left. Vary the overlap and spacing instead of mirroring the light.
function assembly(ridge: Ridge) {
  const { seed, radius, rise } = ridge
  const apex = (seed % 63 - 31) / 100
  const count = 3 + seed % 2
  const parts: Part[] = []
  for (let i = 0; i < count; i++) {
    const n = mix(seed ^ Math.imul(i + 1, 73856093))
    const u = i / (count - 1)
    const span = 2 / count * (1.65 + (n & 31) / 100)
    const peak = i === Math.floor(count / 2)
    const frame = peak ? (seed >>> 2) & 1 : (seed + i + 1) % 4
    // Align the painted summit with the procedural one, accounting for the visible front slope.
    const center = frame === 0 ? .53 : .34
    const x = peak ? Math.max(-1, Math.min(1 - span, apex - center * span)) : -1 + u * (2 - span)
    const height = peak ? rise + footDepth(ridge, apex) * projection : (.45 + ((n >>> 8) & 31) / 105) * rise
    parts.push({ frame, x: x * radius, width: span * radius, height, setback: ((n >>> 16) & 15) / 100 })
  }
  return parts.sort((a, b) => b.setback - a.setback)
}

export function nearbyRidges(ridges: readonly Ridge[], x: number, y: number, half: number) {
  return ridges.filter(r => Math.abs(x - r.x) <= half + r.radius &&
    Math.abs(y - r.y * projection) <= half + r.rise + r.depth + Math.abs(r.lean) * projection)
}

// The atlas stores ten light levels. The same cut rock serves temperate, snowy and volcanic ridges.
export function rockFaces(image: ImageData, sheet: ImageData, ridges: readonly Ridge[], left: number, top: number, scale: number) {
  const { width, height, data } = image
  const depth = new Float32Array(width * height).fill(-Infinity)
  const shade = new Uint8Array(width * height)
  const rows = sheet.height / 4
  const stride = sheet.width, pixels = sheet.data
  const target = new Uint32Array(data.buffer, data.byteOffset, width * height)
  for (const ridge of ridges) {
    const { x, y, radius, lean, seed, biome, rise } = ridge
    const base = y * projection
    const stone = biome === biomeId.inferno ? basalt : granite
    const frost = stone === granite && rise > 435 && seed % 4 === 0
    const parts = assembly(ridge)
    const start = Math.max(0, Math.ceil((x - radius - left) * scale))
    const end = Math.min(width, Math.ceil((x + radius - left) * scale))
    for (let i = start; i < end; i++) {
      const px = left + i / scale, offset = px - x, u = offset / radius
      const foot = Math.fround(base + (lean * u + footDepth(ridge, u)) * projection)
      const hash = mix(seed ^ Math.floor(px / 1.5))
      const longitude = Math.imul(Math.floor(px * 2), 73856093)
      const edge = Math.min(1, (1 - Math.abs(u)) * 6)
      const bottom = Math.round((foot - top) * scale)
      let rim = -Infinity
      for (const part of parts) {
        const a = (offset - part.x) / part.width
        if (a < 0 || a >= 1) continue
        const col = Math.floor(a * stride)
        const span = Math.max(1, Math.round(part.height * scale * edge))
        const b = bottom - Math.round(part.setback * ridge.depth * scale)
        const row = part.frame * rows
        let low = rows - 1
        while (low >= 0 && !pixels[((row + low) * stride + col) * 4 + 3]) low--
        if (low < 0) continue
        const floor = b - Math.ceil((rows - low - 1) * span / rows)
        rim = Math.max(rim, floor - 1)
        const first = Math.max(0, b - span), last = Math.min(height, b)
        for (let j = first; j < last; j++) {
          const v = (b - 1 - j) / span
          const at = ((row + rows - 1 - Math.floor(v * rows)) * stride + col) * 4
          if (!pixels[at + 3]) continue
          const k = j * width + i
          if (depth[k] > foot) continue
          const value = Math.round(pixels[at] / 24)
          const chips = mix(longitude ^ Math.floor((top + j / scale) * 3) ^ seed)
          const light = value + ((chips & 63) === 0 ? 1 : (chips & 63) === 1 ? -1 : 0)
          target[k] = frost && (base - top - j / scale) / rise + value * .022 > .83
            ? tone(snow, light * .68) : tone(stone, light)
          depth[k] = foot
        }
      }
      if (!Number.isFinite(rim) || rim >= height) continue
      const extent = Math.round((2 + rise * .092 * (1 - u * u) * (1 + .6 * u)) * scale)
      const pebble = mix(seed ^ Math.floor(px / 3))
      const contact = scale * (.6 + (hash & 7) * .14)
      for (let j = Math.max(0, rim + 1); j < Math.min(height, rim + extent); j++) {
        const k = j * width + i
        const gap = j - rim
        shade[k] = Math.max(shade[k], gap <= contact ? 3 : 1)
        if (depth[k] !== -Infinity) continue
        if (gap <= contact && (hash & 12) === 4) target[k] = stone[5 + (hash >>> 5 & 1)]
        if (pebble % 3) continue
        const a = (px / 3 - Math.floor(px / 3) - .5) * 2.4, b = (gap / scale - 2 - (pebble & 3)) * 1.9
        if (a * a + b * b < 1) target[k] = stone[b < -.28 ? 7 : a < 0 ? 5 : 3]
      }
    }
  }
  for (let i = 0; i < shade.length; i++) {
    if (!shade[i] || depth[i] !== -Infinity) continue
    const factor = shade[i] === 3 ? .55 : .76
    data[i * 4] *= factor
    data[i * 4 + 1] *= factor
    data[i * 4 + 2] *= factor + .09
  }
  return depth
}
