import { biomeFor } from '../content/biomes.ts'
import { ground } from '../content/ground.ts'
import { fortGeometry, fortPoint } from '../fort.ts'
import { random } from '../random.ts'
import { cellAt, center, obstruction, roadVerges, routes, tile, walkable, type Ground, type Terrain } from '../terrain.ts'
import { hillContour, lip } from '../contour.ts'
import { projection, radius, type Level, type Point } from '../world.ts'
import { battleRoads, roadBetween } from './battle-roads.ts'
import { woodland } from './woodland.ts'

type Roll = ReturnType<typeof random>

export function landscape(level: Level, roll: Roll, bearings: readonly Point[] | undefined): Terrain {
  const { width, height, buildings, towers, guards, fort } = level
  const { lowland, liquid, wooded: obstacle, landmarks } = biomeFor(level.biome).landscape
  const cols = width / tile, rows = height / tile
  const cells = new Array<Ground>(cols * rows).fill(lowland)
  const roadRoll = random(level.seed ^ Math.imul(level.number, 0x7f4a7c15))
  const { trail, paths } = battleRoads(level, bearings, roadRoll)
  const centers = cells.map((_, i) => center(level, i))
  const reserved = new Set<number>()
  const verges = new Set<number>()
  function reserveRoad(points: readonly Point[]) {
    for (const p of points) {
      const col = Math.floor((p.x + width / 2) / tile), row = Math.floor((p.y + height / 2) / tile)
      for (let j = Math.max(0, row - 2); j <= Math.min(rows - 1, row + 4); j++) {
        for (let k = Math.max(0, col - 2); k <= Math.min(cols - 1, col + 2); k++) {
          const i = j * cols + k
          const { x, y } = centers[i]
          if (Math.hypot(x - p.x, y - p.y) < 19) reserved.add(i)
          if (roadVerges(x - p.x, y - p.y)) verges.add(i)
        }
      }
    }
  }
  reserveRoad(trail)
  reserveRoad(paths)

  const keep = fort && buildings[fort.keep]
  const geometry = fortGeometry(fort)
  const posts = [...buildings, ...towers, ...guards]
  const open = cells.map((_, i) => {
    const { x, y } = centers[i]
    if (keep) {
      const axes = fortPoint(keep, x, y, geometry)
      if (Math.max(Math.abs(axes.x - keep.x), Math.abs(axes.y - keep.y)) <= geometry.outerBank + 48) return false
    }
    return !posts.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 100 ** 2)
  })

  // Each quarter has a distinct landmark, with a clear approach from the central lane.
  const remaining = [...landmarks]
  let hillX = 0
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const kind = remaining.splice(roll(remaining.length), 1)[0]
      const cx = sx * (width / 2 - 106 - roll(52))
      const cy = sy * (height / 2 - 108 - roll(30))
      const rx = 74 + roll(28), ry = 58 + roll(25)
      const phase = roll(628) / 100
      for (let i = 0; i < cells.length; i++) {
        if (!open[i] || reserved.has(i)) continue
        const p = centers[i]
        const x = p.x - cx, y = p.y - cy
        if (Math.abs(x) > 145 || Math.abs(y) > 116) continue
        const bend = Math.sin(x / 32 + phase) * 17 + Math.cos(x / 13) * 5
        const distance = (x / rx) ** 2 + ((y - bend) / ry) ** 2 + 0.1 * Math.sin(y / 11 + phase)
        if (kind === 'channel') {
          const channel = (x / 126) ** 2 + ((y - bend * 1.8) / (ry * .68)) ** 2
          if (channel + .3 * Math.cos(x / 14 + phase) < 1) cells[i] = liquid
        } else if (kind === 'ravine') {
          if ((x / 122) ** 2 + ((y - bend * 1.65) / 21) ** 2 < 1) cells[i] = ground.ravine
        } else if (kind === 'hill') {
          if (distance > 1.25) continue
          cells[i] = distance < 0.62 ? ground.high : ground.cliff
        } else if (kind === 'lake') {
          if (distance < 1) cells[i] = liquid
        } else if (distance < .72) cells[i] = ground.mountain
      }
      if (kind === 'hill') {
        hillX = cx
        // Rim every drop, including where a road or protected site clipped the contour.
        for (let i = 0; i < cells.length; i++) {
          if (cells[i] !== ground.high) continue
          if ([1, -1, cols, -cols].some(d => cells[i + d] === lowland)) cells[i] = ground.cliff
        }
        for (let i = 0; i < cells.length; i++) {
          const { x, y } = centers[i]
          if (Math.abs(x - cx) < 25 && (y - cy) * sy <= 0 && cells[i] === ground.cliff) cells[i] = ground.slope
        }
      }
    }
  }
  const hill = hillContour({ ...level, terrain: { cells, trail } })
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== ground.cliff) continue
    const { x, y } = centers[i]
    const row = y * projection
    if (hill.depth(x, row) > hill.faceWidth(x, row) - lip) cells[i] = ground.high
  }
  const shaped = { ...level, terrain: { cells, trail } }
  const ramps = centers.filter((_, i) => cells[i] === ground.slope)
    .sort((a, b) => Math.abs(a.x - hillX) - Math.abs(b.x - hillX))
  const lanes = trail.filter(p => Math.abs(p.x) < width / 2 && Math.abs(p.y) < height / 2)
  for (const ramp of ramps) {
    const lane = lanes.reduce((a, b) => Math.hypot(a.x - ramp.x, a.y - ramp.y) <
      Math.hypot(b.x - ramp.x, b.y - ramp.y) ? a : b)
    if (Math.hypot(lane.x - ramp.x, lane.y - ramp.y) > 160) continue
    const spur = roadBetween(ramp, lane, .18 * Math.sign(hillX))
    if (spur.some(p => obstruction(shaped, p.x, p.y, radius))) continue
    paths.push(...spur)
    reserveRoad(spur)
    break
  }
  const wooded = woodland(level)
  for (const [i, p] of centers.entries()) {
    if (open[i] && !verges.has(i) && cells[i] === lowland && wooded(p)) cells[i] = obstacle
  }
  const first = buildings[0]
  const next = routes(cols, cells, cellAt(level, first.x, first.y))
  for (let i = 0; i < cells.length; i++) {
    if (next[i] < 0 && walkable(cells[i])) cells[i] = obstacle
  }
  for (const { x, y } of posts) {
    if (next[cellAt(level, x, y)] < 0) throw new RangeError(`Unreachable site at (${x}, ${y})`)
  }
  return { cells, trail, paths }
}
