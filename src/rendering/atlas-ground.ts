import { rowHeight, spacing, type Kingdom } from '../generation/campaign.ts'
import { along, shore } from '../generation/roads.ts'
import { projection } from '../world.ts'
import type { Tile } from './atlas.ts'
import { tone, type Grain } from './contour.ts'

export const maxRise = 62
export const fringe = 24
const grass = [0x435936, 0x5c773b, 0x718940, 0x859d46, 0x98b551, 0xaac359, 0xc3ce69]
const ash = [0x392937, 0x4d303c, 0x603741, 0x754246, 0x894b47, 0xa45b4b, 0xba6a4e]
const granite = [0x403743, 0x51424b, 0x67514f, 0x7d6258, 0x977762, 0xae906f, 0xc8ab82, 0xe7cca4, 0xffe6bf]
const basalt = [0x2d2332, 0x3c2938, 0x4f303b, 0x65404a, 0x83484a, 0x9b584e, 0xb77152, 0xcf855a, 0xe6a16c]

// Measure distance in projected pixels so raised ground cannot cover a road or settlement.
function clearance(world: Kingdom, left: number, top: number, width: number, depth: number) {
  const margin = 80
  const west = left - margin, north = top - margin
  const w = width + 2 * margin, h = depth + 2 * margin
  const field = new Uint16Array(w * h).fill(1000)
  function mark(x: number, y: number, r: number) {
    const cx = Math.round(x) - west, cy = Math.round(y * projection) - north
    if (cx < -r || cy < -r || cx >= w + r || cy >= h + r) return
    for (let j = Math.max(0, cy - r); j <= Math.min(h - 1, cy + r); j++) {
      const span = Math.floor(Math.sqrt(r * r - (cy - j) ** 2))
      const start = Math.max(0, cx - span), end = Math.min(w - 1, cx + span)
      if (start <= end) field.fill(0, j * w + start, j * w + end + 1)
    }
  }
  const row = rowHeight * projection
  for (let j = Math.floor(north / row) - 2; j <= Math.ceil((north + h) / row) + 2; j++) {
    for (let i = Math.floor(west / spacing) - 2; i <= Math.ceil((west + w) / spacing) + 2; i++) {
      const site = world.at(i, j)
      mark(site.x, site.y, 19)
      for (const road of world.roads(site)) {
        const { a, b, via } = road
        if (a.id !== site.id) continue
        if (Math.max(a.x, b.x, via.x) < west - 5 || Math.min(a.x, b.x, via.x) > west + w + 5
          || Math.max(a.y, b.y, via.y) * projection < north - 5
          || Math.min(a.y, b.y, via.y) * projection > north + h + 5) continue
        const steps = Math.ceil((Math.hypot(a.x - via.x, a.y - via.y) + Math.hypot(b.x - via.x, b.y - via.y)) / 3)
        for (let k = 0; k <= steps; k++) {
          const point = along(road, k / steps)
          mark(point.x, point.y, 5)
        }
      }
    }
  }
  for (let i = w + 1, y = 1; y < h - 1; y++, i += 2) {
    for (let x = 1; x < w - 1; x++, i++) {
      field[i] = Math.min(field[i], field[i - 1] + 10, field[i - w] + 10, field[i - w - 1] + 14, field[i - w + 1] + 14)
    }
  }
  for (let i = (h - 1) * w - 2, y = h - 2; y > 0; y--, i -= 2) {
    for (let x = w - 2; x > 0; x--, i--) {
      field[i] = Math.min(field[i], field[i + 1] + 10, field[i + w] + 10, field[i + w - 1] + 14, field[i + w + 1] + 14)
    }
  }
  return (x: number, y: number) => field[(y + margin) * w + x + margin] / 10
}

export function atlasGround(world: Kingdom, noise: Grain, { left, top, size }: Tile) {
  const west = left - fringe, north = top - 4
  const width = size + 2 * fringe, depth = size + maxRise + fringe + 4
  const distance = clearance(world, west, north, width, depth)
  const elevations = new Float32Array(width * depth)
  const water = new Float32Array(elevations.length)
  const heat = new Float32Array(elevations.length)
  const index = (x: number, y: number) => (y - north) * width + x - west
  for (let j = 0; j < depth; j++) {
    const y = north + j
    for (let i = 0; i < width; i++) {
      const x = west + i, wy = y / projection, at = j * width + i
      const gap = distance(i, j)
      const z = world.height(x, wy) + .08 * noise(x / 14, y / 12)
      const river = world.river(x, wy)
      heat[at] = world.heat(x, wy)
      water[at] = Math.max(river / 44, Math.min(shore - z, (gap - 2) / 30))
      const fold = noise((x + y * .48) / 14, y / 15)
      const rise = Math.max(0, z - .12) ** 1.65 * (93 + fold * 29)
      elevations[at] = water[at] > 0 ? 0 : Math.min(maxRise, rise, Math.max(0, gap - 1) * .79)
    }
  }
  const rise = (x: number, y: number) => elevations[index(x, y)]
  function color(x: number, y: number) {
    const at = index(x, y)
    const inferno = heat[at] > 0
    const grit = noise(x, y)
    const d = water[at]
    if (d > 0) {
      const ripple = noise(x / 8, y) + noise(x / 23, y / 5) * .65
      const lip = d < .032 + ripple * .010
      if (inferno) return lip ? 0x52293b : tone([0xb4372b, 0xe65322, 0xff8526, 0xffbf43], 1 + d * 8 + ripple)
      if (lip) return water[at - width] < d ? 0x9f8961 : 0xe1e7a9
      return tone([0x1e526e, 0x246e8d, 0x298ba0, 0x3da9ad, 0x68c8b7, 0xa0dbbf],
        5.2 - Math.sqrt(d) * 7.3 + ripple * .6 + grit * .16)
    }
    const h = elevations[at]
    const dx = (elevations[at + 1] - elevations[at - 1]) / 2
    const dy = (elevations[at + width] - elevations[at - width]) / 2
    const light = (.73 * dx + .56 * dy + .55) / Math.hypot(dx, dy, 1)
    const seam = noise((x + y * .42) / 5, y / 7)
    if (h > 12 + seam * 5 + grit * 2 && (h > 24 || Math.hypot(dx, dy) > .62)) {
      return tone(inferno ? basalt : granite, 3.3 + light * 3.9 + seam * 1.6 + grit * .66 + (h - 25) * .065)
    }
    const shade = Math.min(1.7, Math.max(0, rise(x - 8, y - 3) - h - 8) * .12)
    return tone(inferno ? ash : grass, 3.2 + light * 2.3 - shade + .93 * noise(x / 6, y / 5) + grit * .61)
  }
  return {
    rise, color,
    dry: (x: number, y: number) => water[index(x, y)] < -.02,
    open: (x: number, y: number) => distance(x - west, y - north) > 5,
    inferno: (x: number, y: number) => heat[index(x, y)] > 0,
  }
}
