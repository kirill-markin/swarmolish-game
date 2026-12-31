import { ground, type Ground } from '../content/ground.ts'
import { tile, walkable } from '../terrain.ts'
import { wizardTargetRadius } from '../wizard.ts'
import type { Point } from '../world.ts'
import { identity } from './campaign-base.ts'
import { minQueue, worldStep } from './world-grid.ts'
import type { GeneratedWorld } from './world-network.ts'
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

function blockedTargetTiles(terrain: ReturnType<typeof wizardGround>, x: number, y: number) {
  const radius = wizardTargetRadius
  let blocked = 0
  for (let dx = -radius; dx <= radius; dx += tile) {
    for (let dy = -radius; dy <= radius; dy += tile) {
      if (dx * dx + dy * dy <= radius ** 2 && !walkable(terrain(x + dx, y + dy))) blocked++
    }
  }
  return blocked
}

export function* wizardLessonRoute(world: GeneratedWorld, recorded: RecordedDistrict | undefined, from: Point): Generator<void, Point[]> {
  const village = world.sites.find(site => site.id === identity(-1, 0))!
  const terrain = wizardGround(world, recorded)
  const candidates: { point: Point, blocked: number, distance: number }[] = []
  for (let west = 210; west <= 570; west += 3 * tile) {
    for (let north = 138; north <= 462; north += 3 * tile) {
      const x = village.x - west, y = village.y - north
      if (!walkable(terrain(x, y))) continue
      const blocked = blockedTargetTiles(terrain, x, y)
      candidates.push({ point: { x, y }, blocked, distance: Math.hypot(west - 390, north - 282) })
    }
    yield
  }
  // Keep the marker stable on reload, even after the wizard has started walking.
  candidates.sort((a, b) => a.blocked - b.blocked || a.distance - b.distance)
  for (const { point } of candidates) {
    const path = yield* walk(world, terrain, from, point)
    const end = path.at(-1)
    if (end && end.x === point.x && end.y === point.y) return path
  }
  return []
}

export function wizardRoute(world: GeneratedWorld, recorded: RecordedDistrict | undefined, from: Point, to: Point) {
  return walk(world, wizardGround(world, recorded), from, to)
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
