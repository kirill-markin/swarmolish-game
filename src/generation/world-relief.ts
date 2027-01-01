import { campaignRelief, mix, type WorldLayout } from './campaign-base.ts'
import { random } from '../random.ts'
import { minQueue, segmentDepth, segmentIndex, worldCols, worldGrid, worldStep, type Segment, type WorldGrid } from './world-grid.ts'

const shelf = (x: number, y: number, rx: number, ry: number) => (1 - Math.hypot(x / rx, y / ry)) * Math.min(rx, ry)
export const unitInterval = (value: number) => Math.min(1, Math.max(0, value))

type Noise = ReturnType<typeof campaignRelief>['smooth']

function legacyElevation(seed: number, smooth: Noise, { worldWidth, worldHeight }: WorldGrid) {
  const roll = random(seed)
  // Index shelves in warped coordinates. Only nearby landforms can raise the ocean floor.
  const shelves = new Map<number, { x: number, y: number, rx: number, ry: number }[]>()
  const bucket = (n: number) => Math.floor(n / 8192)
  function addShelf(x: number, y: number, rx: number, ry: number) {
    const plate = { x, y, rx, ry }
    const reach = 1 + 5600 / Math.min(rx, ry)
    for (let j = bucket(y - ry * reach); j <= bucket(y + ry * reach); j++) {
      for (let i = bucket(x - rx * reach); i <= bucket(x + rx * reach); i++) {
        const key = j * 1024 + i
        const local = shelves.get(key)
        if (local) local.push(plate)
        else shelves.set(key, [plate])
      }
    }
  }
  const rotation = roll(628) / 100
  for (let i = 0; i < 7; i++) {
    const angle = rotation + i * Math.PI * 2 / 7 + roll(27) / 100
    const x = Math.cos(angle) * worldWidth * (.25 + roll(11) / 100)
    const y = Math.sin(angle) * worldHeight * (.26 + roll(10) / 100)
    const extent = 8800 + roll(11800)
    addShelf(x, y, extent * (1 + roll(32) / 100), extent * (.63 + roll(47) / 100))
    const bearing = roll(628) / 100
    for (let j = 0; j < 9; j++) {
      const t = bearing + j * .24
      const r = extent * (.88 + roll(70) / 100)
      addShelf(x + Math.cos(t) * r, y + Math.sin(t) * r, 1100 + roll(4200), 900 + roll(3100))
    }
  }
  addShelf(roll(14000) - 7000, roll(12000) - 6000, 16300 + roll(7200), 11600 + roll(5300))

  // Smaller offshore chains occupy some of the gaps between large shelves.
  for (let i = 0; i < 13; i++) {
    let x = roll(worldWidth) - worldWidth / 2, y = roll(worldHeight) - worldHeight / 2
    let angle = roll(628) / 100
    const count = 4 + roll(11)
    for (let j = 0; j < count; j++) {
      addShelf(x, y, 790 + roll(2200), 620 + roll(1700))
      angle += (roll(161) - 80) / 100
      x += Math.cos(angle) * (1800 + roll(3250))
      y += Math.sin(angle) * (1800 + roll(3250))
    }
  }

  return (x: number, y: number) => {
    const u = x + 5050 * smooth(x / 19300 + 24, y / 15100 - 46) + 1150 * smooth(x / 5300, y / 4600 + 78)
    const v = y + 4590 * smooth(x / 16200 - 29, y / 14800 + 10) + 830 * smooth(x / 3700 + 17, y / 4500)
    const nearby = shelves.get(bucket(u) + 1024 * bucket(v))
    if (!nearby) return -1260
    let land = -5600
    for (const p of nearby) land = Math.max(land, shelf(u - p.x, v - p.y, p.rx, p.ry))
    if (land <= -5400) return land * .225
    const coastal = 1520 * smooth(x / 6750 + 35, y / 6400) + 520 * smooth(x / 2340, y / 2200 - 57)
      + 160 * smooth(x / 870 + 76, y / 810) + 34 * smooth(x / 219, y / 204 + 13)
    const upland = unitInterval(.45 + smooth(u / 5600 + 32, v / 4870 + 69) * .68
      + smooth(x / 1750 + 6, y / 1430 + 42) * .24)
    const mountains = 1510 * upland ** 2 * unitInterval(land / 6200)
    const edge = Math.min(worldWidth / 2 - Math.abs(x), worldHeight / 2 - Math.abs(y))
    return Math.min(land * .225 + (coastal + mountains) * unitInterval((land + 5400) / 6200),
      (edge - 2400) * .51 + coastal * .42)
  }
}

function geography(seed: number, smooth: Noise, grid: WorldGrid) {
  const { worldWidth, worldHeight, centerX, centerY } = grid
  const roll = random(mix(seed ^ 0x7d865831))
  const chance = () => roll(10000) / 10000
  const span = 6100 + 42000 * chance() ** 1.5
  const fragmentation = .18 + .52 * chance()
  const seaLevel = .33 * (chance() + chance() - 1) - .08
  const roughness = .55 + .85 * chance()
  const ruggedness = .55 + .85 * chance()
  const rainfall = .26 + chance() * .4
  const basinDepth = 8 + roll(65)
  const runoff = 8 + roll(10)

  function elevation(x: number, y: number) {
    const dx = (x - centerX) * 2 / worldWidth, dy = (y - centerY) * 2 / worldHeight
    if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) return -1260
    // Combine warped shelves at independent scales. The falloff sinks their
    // outer margins gradually, so coasts turn back before the world boundary.
    const u = x + 5100 * smooth(x / 19300 + 24, y / 15100 - 46)
    const v = y + 4600 * smooth(x / 16200 - 29, y / 14800 + 10)
    const mainland = smooth(u / span + 45, v / span - 76)
    const islands = smooth((u + v) / 12300 - 55, (v - u) / 10600 + 41)
    const rx = dx + (u - x) / 14000 * (1 - Math.abs(dx))
    const ry = dy + (v - y) / 14000 * (1 - Math.abs(dy))
    const rim = (rx * rx * rx) ** 2 + (ry * ry * ry) ** 2
    const land = (1 - fragmentation) * mainland + fragmentation * islands - seaLevel - 1.9 * rim * rim
    if (land < -.56) return -1260
    const coast = roughness * (820 * smooth(x / 3610 + 35, y / 3240) + 290 * smooth(x / 1340, y / 1200 - 57))
      + 92 * smooth(x / 570 + 76, y / 510) + 34 * smooth(x / 219, y / 204 + 13)
    const base = 3600 * land + coast
    if (land <= 0) return base
    const upland = unitInterval(.45 + smooth(u / 5600 + 32, v / 4870 + 69) * .68
      + smooth(x / 1750 + 6, y / 1430 + 42) * .24)
    return base + 1510 * ruggedness * upland ** 2 * unitInterval(land / .38)
  }
  return { elevation, rainfall, basinDepth, runoff, ruggedness }
}

// The drainage divide under the opening farm is artificial. Keep its
// meadow temperate, fading into the surrounding climate past the village.
const wilderness = (x: number, y: number) =>
  unitInterval((Math.hypot(Math.min(x + 1152, Math.max(0, x)), y) - 850) / 850)

export function infernoHeat(smooth: Noise, x: number, y: number) {
  const realm = smooth(x / 9200 + 38, y / 10600 - 34) * .78
    + smooth(x / 3380 - 57, y / 3900 + 7) * .33 + smooth(x / 840 + 5, y / 710 - 13) * .13
  const heat = unitInterval((realm + .19) * 2.7)
  return heat * heat * (3 - 2 * heat) * wilderness(x, y)
}

export function worldRelief(seed: number, layout: WorldLayout, terrainSeed: number) {
  const { smooth } = campaignRelief(seed)
  const grid = worldGrid(seed, layout)
  const { elevation: naturalElevation, rainfall, basinDepth, runoff, ruggedness } = layout !== 3
    ? geography(terrainSeed, campaignRelief(terrainSeed).smooth, grid)
    : { elevation: legacyElevation(seed, smooth, grid), rainfall: .46, basinDepth: 24, runoff: 10, ruggedness: 1 }

  // Reserve a dry approach before routing water. Blend back into the seeded shelf.
  function elevation(x: number, y: number) {
    const z = naturalElevation(x, y)
    const reach = layout !== 3 ? 5400 : 4000
    if (Math.abs(x) > reach || Math.abs(y) > reach) return z
    const radius = Math.hypot(x, y)
    const shore = layout !== 3 ? unitInterval((radius - 1700) / 900)
      * (870 * smooth(x / 1820 + 51, y / 1470) + 340 * smooth(x / 540, y / 510 - 49)) : 0
    return Math.max(z, 1800 - radius * .62 + shore) + Math.max(0, 1700 - radius) * 2.4
  }

  const climate = (x: number, y: number) => smooth(x / 12300 + 10, y / 10400 - 25)
  const moisture = (x: number, y: number, z: number) => {
    const rain = unitInterval(rainfall + climate(x, y) * .46
      + .22 * smooth(x / 4160 - 28, y / 3790 + 12) + .14 * unitInterval(1 - z / 1000))
    return Math.max(rain, .46 * (1 - wilderness(x, y)))
  }
  const temperature = (x: number, y: number, z: number) => .58 + (y - grid.centerY) / grid.worldHeight
    + .16 * smooth(x / 16700 + 48, y / 12700) - Math.max(0, z) / 11800 * wilderness(x, y)
  const fold = (x: number, y: number) => smooth(x / 246 + 30, y / 201 - 44)
  const vegetation = (x: number, y: number) => smooth(x / 715 - 59, y / 803 + 18) * .67 + fold(x, y) * .33
  const inferno = (x: number, y: number) => infernoHeat(smooth, x, y)
  return { seed, terrainSeed, grid, layout, basinDepth, runoff, ruggedness, elevation, moisture, temperature, fold, vegetation, smooth, inferno }
}

export type WorldRelief = ReturnType<typeof worldRelief>

export function drainage(relief: WorldRelief) {
  const { worldRows, gridPoint, gridNeighbors } = relief.grid
  const total = worldCols * worldRows
  const heights = new Float32Array(total), filled = new Float32Array(total), rain = new Float32Array(total)
  const downstream = new Int32Array(total).fill(-1), order: number[] = []
  const seen = new Uint8Array(total)
  const queue = minQueue()
  for (let i = 0; i < total; i++) {
    const { x, y } = gridPoint(i)
    const z = heights[i] = relief.elevation(x, y)
    filled[i] = z
    rain[i] = relief.moisture(x, y, z) ** 2
    if (z <= 0 || i % worldCols === 0 || i % worldCols === worldCols - 1 || i < worldCols || i >= total - worldCols) {
      if (relief.layout === 3) queue.push(i, z)
      seen[i] = 1
    }
  }
  // Only coastal outlets can drain land. Preserve the full heap and its
  // tie order for previously generated campaigns.
  if (relief.layout !== 3) {
    for (let i = 0; i < total; i++) {
      if (seen[i]) continue
      gridNeighbors(i, next => {
        if (seen[next] !== 1) return
        queue.push(next, heights[next])
        seen[next] = 2
      })
    }
  }

  // Visit land from the lowest available outlet and accumulate runoff in reverse order.
  while (queue.size) {
    const { index } = queue.pop()
    order.push(index)
    gridNeighbors(index, (next, distance) => {
      if (seen[next]) return
      seen[next] = 1
      filled[next] = Math.max(heights[next], filled[index] + .04 * distance)
      downstream[next] = index
      queue.push(next, filled[next])
    })
  }
  const upstream = new Int32Array(total).fill(-1)
  for (let j = order.length - 1; j >= 0; j--) {
    const i = order[j], next = downstream[i]
    if (next >= 0) {
      rain[next] += rain[i]
      if (upstream[next] < 0 || rain[upstream[next]] < rain[i]) upstream[next] = i
    }
  }

  const point = (i: number) => {
    const p = gridPoint(i)
    const roll = random(mix(relief.seed ^ i) ^ 0x7d1eb)
    return { x: p.x + roll(163) - 81, y: p.y + roll(163) - 81 }
  }
  const rivers: Segment[] = []
  const lake = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    const next = downstream[i]
    if (heights[i] <= 0 || next < 0) continue
    const { x, y } = gridPoint(i)
    const climate = relief.moisture(x, y, heights[i])
    const depression = filled[i] - heights[i]
    if (climate > .43 && depression > relief.basinDepth) lake[i] = Math.min(176, depression)
    // Begin with a narrow headwater so a broad river never ends in a blunt cap.
    const threshold = climate < .22 ? 45 : relief.runoff
    if (rain[i] < threshold && (upstream[next] !== i || rain[next] < threshold)) continue
    const a = point(i), b = point(next)
    const incoming = upstream[i] >= 0 ? point(upstream[i]) : a
    const outlet = downstream[next] >= 0 ? point(downstream[next]) : b
    const strongest = upstream[next] >= 0 ? point(upstream[next]) : a
    const reach = Math.hypot(b.x - a.x, b.y - a.y)
    const tangent = (dx: number, dy: number) => .32 * reach / Math.max(1, Math.hypot(dx, dy))
    const f = tangent(b.x - incoming.x, b.y - incoming.y)
    const g = tangent(outlet.x - strongest.x, outlet.y - strongest.y)
    const c = { x: a.x + (b.x - incoming.x) * f, y: a.y + (b.y - incoming.y) * f }
    const d = { x: b.x - (outlet.x - strongest.x) * g, y: b.y - (outlet.y - strongest.y) * g }
    const radius = Math.min(122, 18 + Math.sqrt(rain[i]) * 3.5)
    const source = upstream[i] < 0 || rain[upstream[i]] < threshold
    const sway = .15 * relief.smooth((a.x + b.x) / 1510 - 23, (a.y + b.y) / 1360 + 9)
    let start = a
    for (let j = 1; j <= 7; j++) {
      const t = j / 7, s = 1 - t, ripple = 16 * (s * t) ** 2 * sway
      const end = {
        x: s ** 3 * a.x + 3 * s * s * t * c.x + 3 * s * t * t * d.x + t ** 3 * b.x - (b.y - a.y) * ripple,
        y: s ** 3 * a.y + 3 * s * s * t * c.y + 3 * s * t * t * d.y + t ** 3 * b.y + (b.x - a.x) * ripple,
      }
      rivers.push({ a: start, b: end, radius: source ? radius * (.15 + .85 * t) : radius })
      start = end
    }
  }
  return { heights, rivers, lake, layout: relief.layout, terrainSeed: relief.terrainSeed }
}

export type WaterGrid = {
  layout: WorldLayout, terrainSeed?: number, rivers: Segment[], lake: Float32Array, origin?: number, stride?: number
}

// Carry the same drainage into battle, including the neighboring samples
// used by the warped shoreline. No flood of the full world on battle entry.
export function districtWater(grid: WaterGrid, x: number, y: number, width: number, height: number, bounds: WorldGrid): WaterGrid {
  const { left, top, worldRows } = bounds
  const dx = width / 2 + 520, dy = height / 2 + 520
  const rivers = grid.rivers.filter(({ a, b }) => Math.min(a.x, b.x) < x + dx && Math.max(a.x, b.x) > x - dx
    && Math.min(a.y, b.y) < y + dy && Math.max(a.y, b.y) > y - dy)
  const col = Math.max(0, Math.floor((x - dx - left) / worldStep) - 1)
  const row = Math.max(0, Math.floor((y - dy - top) / worldStep) - 1)
  const stride = Math.min(worldCols - col, Math.ceil(2 * dx / worldStep) + 4)
  const rows = Math.min(worldRows - row, Math.ceil(2 * dy / worldStep) + 4)
  const origin = row * worldCols + col
  const lake = new Float32Array(stride * rows)
  for (let j = 0; j < rows; j++) {
    const start = origin + j * worldCols
    lake.set(grid.lake.subarray(start, start + stride), j * stride)
  }
  return { lake, rivers, origin, stride, layout: grid.layout, terrainSeed: grid.terrainSeed }
}

export function waterways(relief: WorldRelief, data: WaterGrid, riverBlend: number) {
  const { left, top, worldRows, gridIndex } = relief.grid
  const { rivers, lake, origin = 0, stride = worldCols } = data
  const findRiver = segmentIndex(rivers, Math.max(50, riverBlend))
  function lakeAt(x: number, y: number) {
    if (!lake.length) return -50
    const u = (x - left + 172 * relief.smooth(x / 483 + 37, y / 420) + 61 * relief.smooth(x / 143, y / 162 + 59)) / worldStep - .5
    const v = (y - top + 158 * relief.smooth(x / 420, y / 470 - 31) + 53 * relief.smooth(x / 184 - 5, y / 132)) / worldStep - .5
    const col = Math.floor(u), row = Math.floor(v)
    if (col < 0 || row < 0 || col >= worldCols - 1 || row >= worldRows - 1) return -50
    const i = (row - Math.floor(origin / worldCols)) * stride + col - origin % worldCols
    const ease = (n: number) => n * n * (3 - 2 * n)
    const fx = ease(u - col), fy = ease(v - row)
    const a = lake[i] * (1 - fx) + lake[i + 1] * fx
    const b = lake[i + stride] * (1 - fx) + lake[i + stride + 1] * fx
    const basin = a * (1 - fy) + b * fy
    // Empty lake cells must fall outside the river blend, even beside a shallow hollow.
    if (riverBlend && basin < 1) return basin - 30 - riverBlend * (1 - basin) ** 2
    return basin - 30
  }
  function pools(x: number, y: number, z: number) {
    // Continue lakes across sea level until the sea exceeds the deepest possible hollow.
    if (z <= -172) return -z
    const basin = lakeAt(x, y)
    const { smooth } = relief
    const belt = smooth(x / 5600 - 65, y / 5280 + 37)
    const wet = relief.moisture(x, y, z)
    const abundance = .68 * belt + wet - Math.max(0, z - 600) / 2350
    if (abundance < -.12) return Math.max(-z, basin)
    const u = x + 155 * smooth(x / 360, y / 289 + 39)
    const v = y + 136 * smooth(x / 420 + 74, y / 320)
    const hollow = 156 * (smooth(u / 805 + 40, v / 644 + 32) + .32 * smooth(u / 296, v / 243)
      + .13 * smooth(x / 98 - 61, y / 135) - .35 - .99 * (1 - unitInterval((abundance + .12) / .99)))
    return Math.max(-z, basin, hollow)
  }
  const clearing = (x: number, y: number) => {
    const dx = Math.min(x + 1152, Math.max(0, x))
    return Math.sqrt(dx * dx + y * y) - 980
  }
  const stillWater = (x: number, y: number, z: number) => Math.min(pools(x, y, z), clearing(x, y))
  const riverAt = (x: number, y: number) => Math.min(segmentDepth(x, y, findRiver(x, y)), clearing(x, y))
  const wetness = (x: number, y: number, z: number) => Math.max(stillWater(x, y, z), riverAt(x, y))
  return { rivers, riverAt, stillWater, wetness, gridIndex }
}
