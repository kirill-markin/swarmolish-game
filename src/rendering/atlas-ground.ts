import type { Kingdom } from '../generation/campaign.ts'
import { along, shore } from '../generation/roads.ts'
import { projection } from '../world.ts'
import type { Tile } from './atlas-tiles.ts'
import { tone, type Grain } from './contour.ts'
import { basalt, granite } from './rock.ts'

export const maxRise = 62
export const fringe = 24
const surfaces = {
  meadow: {
    grass: [0x435936, 0x5c773b, 0x718940, 0x859d46, 0x98b551, 0xaac359, 0xc3ce69],
    dirt: [0x79583f, 0x98734c, 0xb98e5d, 0xc8a06c, 0xd7b37e, 0xe8c58a],
    rock: granite,
  },
  cinders: {
    grass: [0x392937, 0x4d303c, 0x603741, 0x754246, 0x894b47, 0xa45b4b, 0xba6a4e],
    dirt: [0x5e3b41, 0x7c4c46, 0x995d50, 0xa86c55, 0xbb825f, 0xd19468],
    rock: basalt,
  },
}
const waterColors = [0x1c4862, 0x23627e, 0x297e95, 0x369aa5, 0x52b6b3, 0x81d0bd, 0xb4e1c4]
const lavaColors = [0xaf3b34, 0xe45b28, 0xff8526, 0xffbf43, 0xffdd70]

function blend(cool: number, warm: number, mix: number) {
  if (mix === 0) return cool
  if (mix === 1) return warm
  const channel = (shift: number) => {
    const a = cool >> shift & 255, b = warm >> shift & 255
    return Math.round(a + (b - a) * mix) << shift
  }
  return channel(16) | channel(8) | channel(0)
}

export function regionalGround(world: Kingdom, noise: Grain, step: number) {
  const hillDetail = Math.min(1, 24 / step)
  const riverDetail = Math.min(1, 13 / step)
  const landDetail = Math.min(1, 200 / step)
  const [base, ...bands] = world.bands.map(({ heatAbove, atlas }) => ({ heatAbove, cinders: Number(atlas.surface === 'cinders') }))
  const distantWarmth = .46
  function material(layer: 'grass' | 'rock', value: number, warmth: number) {
    return blend(tone(surfaces.meadow[layer], value), tone(surfaces.cinders[layer], value), warmth)
  }
  return (x: number, y: number) => {
    const wy = y / projection
    const height = world.height(x, wy)
    const river = world.river(x, wy)
    const forest = world.forest(x, wy)
    const heat = world.heat(x, wy, height, river, forest)
    // Resolve local climate bands before fading once toward the distant map palette.
    let cinders = base.cinders
    for (const { heatAbove, cinders: next } of bands) {
      const mix = Math.max(0, Math.min(1, distantWarmth + (heat - heatAbove) * 2.4))
      cinders += (next - cinders) * mix
    }
    const warmth = distantWarmth + (cinders - distantWarmth) * landDetail
    const relief = (height - world.height(x - 9, wy - 9)) * 4
    const light = 4.25 + (relief - .95 * Math.max(0, forest) + .62 * noise(x / 8, y / 7)) * hillDetail
    let color = material('grass', light, warmth)
    const rock = Math.min(1, Math.max(0, (height - .24) * 3)) * hillDetail
    if (rock > 0) color = blend(color, material('rock', 4 + relief, warmth), rock)
    const lake = Math.min(1, Math.max(0, (shore - height) * 24)) * landDetail
    const channel = Math.min(1, Math.max(0, (river + step / 2) / step)) * riverDetail
    const depth = Math.max(lake, channel)
    if (depth > 0) return blend(color, tone(waterColors, 3.8 - Math.min(2.5, (lake + channel) * 1.8)), depth)
    const { atlas: { lavaAbove } } = world.biomeAtHeat(heat)
    if (lavaAbove !== undefined && heat > lavaAbove && river < -20 && height > shore + .10 && height < .22) {
      const pool = noise(x / 33 + 110, y / 27 - 54) + .23 * noise(x / 13, y / 11)
      const lava = Math.min(1, Math.max(0, (pool - .27) * 4)) * hillDetail
      return blend(color, tone(lavaColors, 1 + 3 * lava), lava)
    }
    return color
  }
}

// Measure distance in projected pixels so raised ground cannot cover a road or settlement.
function clearance(world: Kingdom, left: number, top: number, width: number, depth: number) {
  const margin = 80
  const west = left - margin, north = top - margin
  const w = width + 2 * margin, h = depth + 2 * margin
  const field = new Uint16Array(w * h).fill(1000)
  const track = new Uint8Array(width * depth).fill(255)
  function mark(x: number, y: number, r: number) {
    const cx = Math.round(x) - west, cy = Math.round(y * projection) - north
    if (cx < -r || cy < -r || cx >= w + r || cy >= h + r) return
    for (let j = Math.max(0, cy - r); j <= Math.min(h - 1, cy + r); j++) {
      const span = Math.floor(Math.sqrt(r * r - (cy - j) ** 2))
      const start = Math.max(0, cx - span), end = Math.min(w - 1, cx + span)
      if (start <= end) field.fill(0, j * w + start, j * w + end + 1)
    }
  }
  function pave(x: number, y: number) {
    const cx = x - left, cy = y * projection - top
    for (let j = Math.max(0, Math.ceil(cy - 6)); j <= Math.min(depth - 1, cy + 6); j++) {
      for (let i = Math.max(0, Math.ceil(cx - 6)); i <= Math.min(width - 1, cx + 6); i++) {
        const index = j * width + i
        track[index] = Math.min(track[index], Math.round(3 * ((i - cx) ** 2 + (j - cy) ** 2)))
      }
    }
  }
  for (const site of world.sitesIn(west - 24, (north - 24) / projection, west + w + 24, (north + h + 24) / projection)) {
    mark(site.x, site.y, 19)
  }
  for (const road of world.roadsIn(west - 6, (north - 6) / projection, west + w + 6, (north + h + 6) / projection)) {
    const { a, b, via } = road
    const length = Math.hypot(a.x - via.x, a.y - via.y) + Math.hypot(b.x - via.x, b.y - via.y)
    const steps = Math.ceil(length / 1.5)
    for (let k = 0; k <= steps; k++) {
      const point = along(road, k / steps)
      if (k % 2 === 0 || k === steps) mark(point.x, point.y, 6)
      pave(point.x, point.y)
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
  return { track, distance: (x: number, y: number) => field[(y + margin) * w + x + margin] / 10 }
}

export function atlasGround(world: Kingdom, noise: Grain, { left, top, size }: Tile) {
  return atlasGroundRegion(world, noise, left, top, size, size)
}

export function atlasGroundRegion(world: Kingdom, noise: Grain, left: number, top: number, cols: number, rows: number) {
  const west = left - fringe, north = top - 10
  const width = cols + 2 * fringe, depth = rows + maxRise + fringe + 10
  const { distance, track } = clearance(world, west, north, width, depth)
  const elevations = new Float32Array(width * depth)
  const water = new Float32Array(elevations.length)
  const heat = new Float32Array(elevations.length)
  const biomes = new Uint32Array(elevations.length)
  const bands = world.bands.map(({ heatAbove, atlas }) => ({ heatAbove, palette: surfaces[atlas.surface] }))
  const cover = new Float32Array(elevations.length)
  const lava = new Uint8Array(elevations.length)
  const index = (x: number, y: number) => (y - north) * width + x - west
  for (let j = 0; j < depth; j++) {
    const y = north + j
    for (let i = 0; i < width; i++) {
      const x = west + i, wy = y / projection, at = j * width + i
      const gap = distance(i, j)
      const height = world.height(x, wy)
      const z = height + .08 * noise(x / 14, y / 12)
      const river = world.river(x, wy)
      cover[at] = world.forest(x, wy)
      heat[at] = world.heat(x, wy, height, river, cover[at])
      const { id, atlas: { lavaAbove } } = world.biomeAtHeat(heat[at])
      biomes[at] = id
      const lake = Math.min(shore - z, (gap - 2) / 30)
      const pool = lavaAbove !== undefined && heat[at] > lavaAbove && river < -20 && z > shore + .10 && z < .22 && gap > 2
        ? Math.min((heat[at] - lavaAbove) * .55, (z - shore - .10) * .7, (.22 - z) * .6,
          (-river - 20) / 38, (gap - 2) / 24,
          .45 * (noise(x / 33 + 110, y / 27 - 54) + .23 * noise(x / 13, y / 11) - .27))
        : 0
      lava[at] = Number(pool > 0)
      water[at] = Math.max(river / 38, lake, pool > 0 ? pool : -1)
      const fold = noise((x + y * .48) / 14, y / 15)
      const rise = water[at] > 0
        ? -Math.min(3, water[at] * 44)
        : Math.max(0, z - .12) ** 1.65 * (93 + fold * 29)
      elevations[at] = Math.min(maxRise, rise, Math.max(0, gap - 1) * .79)
    }
  }
  const rise = (x: number, y: number) => elevations[index(x, y)]
  function color(x: number, y: number) {
    const at = index(x, y)
    const grit = noise(x, y)
    const seam = noise((x + y * .42) / 5, y / 7)
    const material = (layer: keyof typeof surfaces.meadow, value: number) => {
      let color = tone(bands[0].palette[layer], value)
      for (let i = 1; i < bands.length; i++) {
        const { heatAbove, palette } = bands[i]
        const mix = Math.max(0, Math.min(1, .5 + 2.4 * (heat[at] - heatAbove) + .23 * seam + .12 * grit))
        if (mix > 0) color = blend(color, tone(palette[layer], value), mix)
      }
      return color
    }
    const d = water[at]
    if (d > 0) {
      const ripple = noise(x / 8, y) + noise(x / 23, y / 5) * .65
      const bank = Math.max(-1, Math.min(1, 13 * (d - water[at - width - 1])))
      if (lava[at]) return d < .026 + ripple * .008 ? 0x61333c : tone(lavaColors, .8 + d * 18 + ripple * 1.35 - bank)
      if (d < .038 + ripple * .009) return bank > .32 ? 0x4f7974 : 0xb7d4a3
      return tone(waterColors, 6.1 - Math.sqrt(d) * 8.5 + ripple * .85 + grit * .16 - Math.max(0, bank) * 1.6)
    }
    const road = Math.sqrt(track[at] / 3)
    if (road < 4.5 + grit * .55) {
      const facing = (track[at + width + 1] - track[at - width - 1]) / 70
      const crown = road > 2.7 ? 1.3 * facing : -.57 * Math.max(0, 1 - Math.abs(road - 1.5))
      const stone = .8 * noise(x / 3, y / 2) + .85 * grit
      return material('dirt', 4.0 - road * .32 + crown + stone)
    }
    const h = elevations[at]
    const dx = (elevations[at + 1] - elevations[at - 1]) / 2
    const dy = (elevations[at + width] - elevations[at - width]) / 2
    const light = (.73 * dx + .56 * dy + .55) / Math.hypot(dx, dy, 1)
    if (h > 8) {
      const faceX = (rise(x + 3, y) - rise(x - 3, y)) / 6
      const faceY = (rise(x, y + 3) - rise(x, y - 3)) / 6
      const joint = noise((x + y * .58) / 8, y / 13)
      if (h > 12 + joint * 4 && (h > 23 || Math.hypot(faceX, faceY) > .62)) {
        const sun = (.84 * faceX + .49 * faceY + .47) / Math.hypot(faceX, faceY, 1)
        const grains = noise((x + y * .58) / 3.4, y / 4.8)
        return material('rock', 2.6 + sun * 3 + joint * 1.25 + grains * .38 + (h - 25) * .04)
      }
    }
    const bank = Math.max(water[at + 1], water[at - 1], water[at + width], water[at - width])
    if (bank > 0) return material('dirt', 2.6 + light + grit)
    const shade = Math.min(1.7, Math.max(0, rise(x - 8, y - 3) - h - 8) * .12)
    return material('grass', 3.2 + light * 2.3 - shade + .93 * noise(x / 6, y / 5) + grit * .61 - 1.2 * Math.max(0, cover[at]))
  }
  return {
    rise,
    color,
    dry: (x: number, y: number) => water[index(x, y)] < -.02,
    wetness: (x: number, y: number) => water[index(x, y)],
    lava: (x: number, y: number) => lava[index(x, y)] !== 0,
    warmth: (x: number, y: number) => heat[index(x, y)],
    roadDistance: (x: number, y: number) => Math.sqrt(track[index(x, y)] / 3),
    open: (x: number, y: number) => distance(x - west, y - north) > 3,
    forest: (x: number, y: number) => cover[index(x, y)],
    biome: (x: number, y: number) => biomes[index(x, y)],
  }
}
