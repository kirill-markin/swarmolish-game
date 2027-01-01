import type { Scar } from './scars.ts'
import { ground, type Ground } from '../content/ground.ts'
import { tile, walkable } from '../terrain.ts'
import { wizardTargetRadius } from '../wizard.ts'
import type { Point } from '../world.ts'
import { identity } from './campaign-base.ts'
import { minQueue, worldStep } from './world-grid.ts'
import { townReach, type GeneratedWorld } from './world-network.ts'
import { wizardGround, type RecordedDistrict } from './world-settlements.ts'

const steps = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
const passable = (land: Ground) => walkable(land) || land === ground.water

// Remove short zigzags without cutting diagonally across blocked corners or bypassing a bridge.
function shortcut(a: Point, b: Point, terrain: ReturnType<typeof wizardGround>) {
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.max(Math.abs(dx), Math.abs(dy))
  if (length > worldStep) return false
  const land = terrain(a.x, a.y)
  const count = Math.ceil(length / tile)
  let x = a.x, y = a.y
  for (let d = 1; d <= count; d++) {
    const u = a.x + dx * d / count, v = a.y + dy * d / count
    if (terrain(u, v) !== land || terrain(x, v) !== land || terrain(u, y) !== land) return false
    x = u
    y = v
  }
  return true
}

export function* wizardLessonRoute(world: GeneratedWorld, recorded: RecordedDistrict | undefined, from: Point, start: Point): Generator<void, Point[]> {
  const village = world.sites.find(site => site.id === identity(-1, 0))!
  const terrain = wizardGround(world, recorded)
  // Anchor the marker to the original spawn even when a reload resumes partway through the walk.
  const middle = (start.x + village.x) / 2
  const y = village.y - 282
  for (let offset = 0; offset <= 2 * wizardTargetRadius; offset += tile) {
    for (const x of offset ? [middle - offset, middle + offset] : [middle]) {
      if (!walkable(terrain(x, y))) continue
      const path = yield* walk(world, terrain, from, { x, y })
      const end = path.at(-1)
      if (end && end.x === x && end.y === y) return path
    }
    yield
  }
  return []
}

// Start on the near shore. Fan out around it if the nearest bank lies in ocean or mountains.
export function* wizardRefuge(world: GeneratedWorld, recorded: RecordedDistrict | undefined, from: Point, scar: Scar): Generator<void, Point[]> {
  const terrain = wizardGround(world, recorded)
  const start = Math.atan2(from.y - scar.y, from.x - scar.x)
  for (let inset = tile * 2; inset < 12 * worldStep; inset *= 2) {
    const radius = scar.radius + inset
    for (let i = 0; i < 64; i++) {
      const angle = start + (i % 2 ? i + 1 : -i) * Math.PI / 64
      const x = scar.x + Math.cos(angle) * radius, y = scar.y + Math.sin(angle) * radius
      if (walkable(terrain(x, y))) return [{ x, y }]
      if (i % 8 === 7) yield
    }
  }
  // An island can disappear without leaving a single dry pixel on the impact rim.
  const distance = (p: Point) => (p.x - from.x) ** 2 + (p.y - from.y) ** 2
  const nearby = world.sites.filter(site => !world.impacts.lost.has(site.id)
    && (site.x - scar.x) ** 2 + (site.y - scar.y) ** 2 > (scar.radius + tile) ** 2)
  nearby.sort((a, b) => distance(a) - distance(b))
  for (const site of nearby) {
    for (const [dx, dy] of steps) {
      const x = site.x + tile * 6 * dx, y = site.y + tile * 6 * dy
      if ((x - scar.x) ** 2 + (y - scar.y) ** 2 > (scar.radius + tile) ** 2 && walkable(terrain(x, y))) return [{ x, y }]
    }
    yield
  }
  return []
}

export function wizardRoute(world: GeneratedWorld, recorded: RecordedDistrict | undefined, from: Point, to: Point) {
  return walk(world, wizardGround(world, recorded), from, to)
}

// Teleporting or rebuilding can start inside a walled keep, with no route out.
export function* wizardLanding(world: GeneratedWorld, recorded: RecordedDistrict | undefined, point: Point): Generator<void, Point[]> {
  const terrain = wizardGround(world, recorded)
  if (walkable(terrain(point.x, point.y))) return [point]
  const cx = (Math.floor(point.x / tile) + .5) * tile
  const cy = (Math.floor(point.y / tile) + .5) * tile
  let best: Point | undefined
  let distance = townReach(world.relief.layout)
  function consider(x: number, y: number) {
    const gap = Math.hypot(x - point.x, y - point.y)
    if (gap < distance && walkable(terrain(x, y))) {
      distance = gap
      best = { x, y }
    }
  }
  for (let r = tile; r - tile / 2 < distance; r += tile) {
    for (let d = -r; d < r; d += tile) {
      consider(cx + d, cy - r)
      consider(cx + r, cy + d)
      consider(cx - d, cy + r)
      consider(cx - r, cy - d)
    }
    yield
  }
  return best ? [best] : []
}

// Weighted A* keeps an overview trip proportional to its length in open country.
// Never allocate a world-sized battle grid. Yield between slices for brush probes.
function* walk(world: GeneratedWorld, terrain: ReturnType<typeof wizardGround>, from: Point, to: Point): Generator<void, Point[]> {
  if (world.indexAt(to.x, to.y) < 0 || world.indexAt(from.x, from.y) < 0) return []
  const { left, top, worldWidth } = world.relief.grid
  const cols = worldWidth / tile
  const key = (x: number, y: number) => Math.floor((y - top) / tile) * cols + Math.floor((x - left) / tile)
  const point = (index: number) => ({ x: left + (index % cols + .5) * tile, y: top + (Math.floor(index / cols) + .5) * tile })
  const start = key(from.x, from.y)
  const goal = point(key(to.x, to.y))
  if (terrain(goal.x, goal.y) === ground.water) return []
  const distance = (x: number, y: number) => Math.hypot(x - goal.x, y - goal.y)
  const queue = minQueue()
  const visited = new Set<number>()
  const costs = new Map([[start, 0]])
  const previous = new Map<number, number>()
  queue.push(start, 0)
  let best = start, gap = Infinity, stale = 0
  for (let count = 0; queue.size && count < 200000; count++) {
    if (count && !(count % 512)) yield
    const { index } = queue.pop()
    if (visited.has(index)) continue
    visited.add(index)
    const { x, y } = point(index)
    const cell = terrain(x, y)
    const remaining = distance(x, y)
    if (walkable(cell) && remaining < gap) {
      best = index
      gap = remaining
      stale = 0
      if (!gap) break
    }
    // A drop on a settlement icon normally targets a building or a closed wall.
    if (gap < 600 && ++stale > 2048) break
    for (const [dx, dy] of steps) {
      const u = x + dx * tile, v = y + dy * tile, next = key(u, v)
      if (visited.has(next)) continue
      const land = terrain(u, v)
      if (!passable(land) || (dx && dy && (!passable(terrain(u, y)) || !passable(terrain(x, v))))) continue
      // Islands remain accessible. Prefer bridges to stepping onto open water.
      const crossing = land === ground.water && cell !== ground.water ? 32 : 0
      const cost = costs.get(index)! + tile * (crossing + (dx && dy ? Math.SQRT2 : 1))
      if (cost >= (costs.get(next) ?? Infinity)) continue
      previous.set(next, index)
      costs.set(next, cost)
      queue.push(next, cost + 8 * distance(u, v))
    }
  }
  if (gap >= 600) return []
  const path: Point[] = []
  if (best === start) return gap ? [] : [to]
  for (let i = best; i !== start; i = previous.get(i)!) {
    const p = i === best && !gap ? to : point(i)
    if (path.length >= 2 && shortcut(path[path.length - 2], p, terrain)) path.pop()
    path.push(p)
  }
  if (path.length >= 2 && shortcut(path[path.length - 2], from, terrain)) path.pop()
  return path.reverse()
}
