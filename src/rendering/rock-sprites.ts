import { shadowReach, type TerrainShadows } from './grove-shadows.ts'
import { mix, random } from '../random.ts'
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
  return ridges.filter(r => {
    const dx = x - r.x, dy = y - r.y * projection
    const side = half + r.radius
    if (dx < -side - 2 || Math.abs(dy) > half + r.rise + r.depth + Math.abs(r.lean) * projection) return false
    return dx <= side + shadowReach(r)
  })
}

const contours = new WeakMap<ImageData, { top: Uint16Array, bottom: Int16Array, trim: number }>()

function rockContours(sheet: ImageData) {
  const cached = contours.get(sheet)
  if (cached) return cached
  const { width, height, data } = sheet
  const rows = height / 4
  const top = new Uint16Array(width * 4)
  const bottom = new Int16Array(width * 4)
  let trim = 0
  for (let k = 0; k < top.length; k++) {
    const origin = Math.floor(k / width) * rows * width + k % width
    let high = 0, low = rows - 1
    while (high < rows && !data[(origin + high * width) * 4 + 3]) high++
    while (low >= high && !data[(origin + low * width) * 4 + 3]) low--
    top[k] = high
    bottom[k] = high === rows ? -1 : low
    if (high < rows) trim = Math.max(trim, rows - low - 1)
  }
  const result = { top, bottom, trim: trim / rows }
  contours.set(sheet, result)
  return result
}

// Both inspection levels sample the same quarter-unit cuts. Wrap the ends
// of the fractures so that no tile needs to know about its neighbours.
let relief: Int8Array | undefined
function rockRelief() {
  if (relief) return relief
  const cuts = new Int8Array(512 * 512)
  const roll = random(0xb5523)
  function flake(x: number, y: number, length: number, width: number, slope: number) {
    const bend = .1 + roll(7) * .1
    const lip = .2 + roll(7) * .1
    for (let j = 0; j < length; j++) {
      const t = j / length
      const edge = Math.round(x + j * slope + Math.max(0, t - bend) * length * .35)
      const span = Math.ceil(width * Math.min(t / bend, (1 - t) / (1 - bend)))
      for (let i = -Math.ceil(span * lip); i < span * (1 - lip); i++) {
        cuts[((edge + i) & 511) * 512 + ((y + j) & 511)] = i < 0 ? -1 : 1
      }
    }
  }
  for (let i = 0; i < 65; i++) {
    const x = roll(512), y = roll(512)
    const slope = roll(3) ? -.2 - roll(6) * .1 : .15
    flake(x, y, 14 + roll(54), 4 + roll(16), slope)
    for (let j = 0; j < 6; j++) {
      const dy = roll(40)
      flake(x + Math.round(dy * slope) + roll(40) - 20, y + dy, 3 + roll(12), 2 + roll(9), slope - .25)
    }
  }
  for (let i = 0; i < 900; i++) flake(roll(512), roll(512), 2 + roll(5), 1 + roll(3), -.5)
  relief = cuts
  return cuts
}

// The atlas stores ten light levels. The same cut rock serves temperate, snowy and volcanic ridges.
export function rockFaces(image: ImageData, shade: TerrainShadows, sheet: ImageData, ridges: readonly Ridge[],
  left: number, top: number, scale: number) {
  const { width, height, data } = image
  const { depth } = shade
  const extent = Math.ceil(7 * scale)
  const contour = rockContours(sheet)
  const cuts = scale > 1 && ridges.length ? rockRelief() : undefined
  const step = 4 / scale
  const rows = sheet.height / 4
  const stride = sheet.width, pixels = sheet.data
  const target = new Uint32Array(data.buffer, data.byteOffset, width * height)
  for (const ridge of ridges) {
    const { x, y, radius, lean, seed, biome, rise } = ridge
    const base = y * projection
    const stone = biome === biomeId.inferno ? basalt : granite
    const frost = stone === granite && rise > 435 && seed % 4 === 0
    const parts = assembly(ridge)
    // Allow for rounding the setback, scaled cutout and last opaque row.
    const lift = Math.max(...parts.map(p => p.setback * ridge.depth + p.height * contour.trim))
    const { first, last, cast } = shade.projectRidge(ridge, left, top, scale, Math.ceil(lift * scale) + 3)
    for (let i = first; i < last; i++) {
      const px = left + i / scale, offset = px - x, u = offset / radius
      const foot = base + (lean * u + footDepth(ridge, u)) * projection
      const longitude = Math.imul(Math.floor(px * 2), 73856093)
      const edge = Math.min(1, (1 - Math.abs(u)) * 6)
      const bottom = Math.round((foot - top) * scale)
      let rim = -Infinity, crest = Infinity
      for (const part of parts) {
        const a = (offset - part.x) / part.width
        if (a < 0 || a >= 1) continue
        const col = Math.floor(a * stride)
        const heightAtX = part.height * edge
        const span = Math.max(1, Math.round(heightAtX * scale))
        const setback = part.setback * ridge.depth
        const b = bottom - Math.round(setback * scale)
        const row = part.frame * rows
        const index = part.frame * stride + col
        const low = contour.bottom[index]
        if (low < 0) continue
        const peak = b - span + Math.floor(contour.top[index] * span / rows)
        const trim = (rows - low - 1) / rows
        const floor = b - Math.ceil(trim * span)
        if (floor <= peak) continue
        crest = Math.min(crest, peak)
        rim = Math.max(rim, floor - 1)
        if (i < 0 || i >= width) continue
        // Each ledge ends above the collision boundary, even when its foot is off tile.
        const contact = Math.fround(foot - setback - trim * heightAtX)
        const end = Math.min(height, floor)
        const cutX = Math.floor(px * 4) + seed + part.frame * 173
        const cutY = Math.floor(top * 4) + (seed >>> 9) + part.frame * 109
        for (let j = Math.max(0, peak); j < end; j++) {
          const v = (b - 1 - j) / span
          const at = ((row + rows - 1 - Math.floor(v * rows)) * stride + col) * 4
          if (!pixels[at + 3]) continue
          const k = j * width + i
          if (depth[k] > contact) continue
          const value = Math.round(pixels[at] / 24)
          let light = value
          if (cuts) {
            // Offset each plane so cracks break at the painted ledges.
            const column = (cutX + value * 131) & 511
            light += cuts[column * 512 + ((cutY + j * step) & 511)]
          } else {
            const chips = mix(longitude ^ Math.floor((top + j / scale) * 3) ^ seed)
            light += (chips & 63) === 0 ? 1 : (chips & 63) === 1 ? -1 : 0
          }
          target[k] = frost && (base - top - j / scale) / rise + value * .022 > .83
            ? tone(snow, light * .68) : tone(stone, light)
          depth[k] = contact
        }
      }
      if (rim < crest) continue
      cast(i, rim + 1 - crest, rim, rim + 1)
      if (i < 0 || i >= width || rim + extent <= 0 || rim >= height - 1) continue
      const hash = mix(seed ^ Math.floor(px / 1.5))
      const pebble = mix(seed ^ Math.floor(px / 3))
      const skirt = scale * (.6 + (hash & 7) * .14)
      // Widen the contact strip in small pockets along the ledges.
      const pocket = (pebble & 7) < 3 ? Math.max(1, skirt) : 1
      for (let j = Math.max(0, rim + 1); j < Math.min(height, rim + extent); j++) {
        const k = j * width + i
        const gap = j - rim
        if (gap <= pocket) shade.contact(k)
        if (depth[k] !== -Infinity) continue
        if (gap <= skirt && (hash & 12) === 4) target[k] = stone[5 + (hash >>> 5 & 1)]
        if (pebble % 3) continue
        const a = (px / 3 - Math.floor(px / 3) - .5) * 2.4, b = (gap / scale - 2 - (pebble & 3)) * 1.9
        if (a * a + b * b < 1) target[k] = stone[b < -.28 ? 7 : a < 0 ? 5 : 3]
      }
    }
  }
}
