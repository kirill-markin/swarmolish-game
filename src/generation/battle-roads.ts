import { ground } from '../content/ground.ts'
import { extent, moatGeometry, outerBank, overlapsWater, protectedGround, thickness } from '../fort.ts'
import type { random } from '../random.ts'
import { center, pathWidth, routes, tile, trailWidth, walkable, type Ground } from '../terrain.ts'
import { recruitDoor, siteSpec, type Level, type Point } from '../world.ts'
import { postRadius } from './recruits.ts'

const spacing = 4
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

export function roadBetween(a: Point, b: Point, bend: number): Point[] {
  const dx = b.x - a.x, dy = b.y - a.y
  const distance = length(a, b)
  const steps = Math.max(1, Math.ceil(distance * Math.hypot(1, 8 * bend) / spacing))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const sway = Math.sin(t * Math.PI) ** 2 * (bend + Math.sin(t * 2 * Math.PI) * Math.abs(bend) * .5)
    return { x: a.x + dx * t - dy * sway, y: a.y + dy * t + dx * sway }
  })
}

type Clear = (p: Point, size: number) => boolean

function roadPlanner(level: Level, clear: Clear, roll: ReturnType<typeof random>) {
  const cols = level.width / tile
  const centers = Array.from({ length: cols * (level.height / tile) }, (_, i) => center(level, i))
  const grids = new Map<number, Ground[]>()
  function detour(from: Point, targets: readonly Point[], size: number): Point[] | undefined {
    const grid = grids.get(size) ?? centers.map(p => clear(p, size + 3) ? ground.grass : ground.mountain)
    grids.set(size, grid)
    const exits = new Map<number, Point>()
    function nearby(p: Point, visit: (i: number) => void): void {
      const col = Math.floor((p.x + level.width / 2) / tile), row = Math.floor((p.y + level.height / 2) / tile)
      for (let y = Math.max(0, row - 2); y <= row + 2 && y < level.height / tile; y++) {
        for (let x = Math.max(0, col - 2); x <= col + 2 && x < cols; x++) {
          const i = y * cols + x
          if (walkable(grid[i]) && straight(p, centers[i]).every(q => clear(q, size))) visit(i)
        }
      }
    }
    for (const p of targets) nearby(p, i => {
      const other = exits.get(i)
      if (!other || length(p, centers[i]) < length(other, centers[i])) exits.set(i, p)
    })
    const next = routes(cols, grid, [...exits.keys()])
    const starts: number[] = []
    nearby(from, i => { if (next[i] >= 0) starts.push(i) })
    let i = starts.sort((a, b) => length(from, centers[a]) - length(from, centers[b]))[0]
    if (i === undefined) return
    const waypoints = [from, centers[i]]
    while (next[i] !== i) {
      i = next[i]
      waypoints.push(centers[i])
    }
    waypoints.push(exits.get(i)!)
    const road: Point[] = [from]
    for (let first = 0; first < waypoints.length - 1;) {
      let last = waypoints.length - 1
      for (; last > first; last--) {
        const leg = straight(waypoints[first], waypoints[last])
        if (!leg.every(p => clear(p, size))) continue
        road.push(...leg.slice(1))
        break
      }
      if (last === first) return
      first = last
    }
    return road
  }

  return function join(from: Point, network: readonly Point[], size: number): Point[] {
    const bend = (roll(2) ? 1 : -1) * (12 + roll(19))
    const targets = network.filter(p => clear(p, size)).sort((a, b) => length(from, a) - length(from, b))
    for (const p of targets.slice(0, 20)) {
      const curve = roadBetween(from, p, bend / Math.max(100, length(from, p)))
      if (curve.every(q => clear(q, size))) return curve
      const direct = straight(from, p)
      if (direct.every(q => clear(q, size))) return direct
    }
    const route = detour(from, targets.filter((_, i) => i % 3 === 0), size)
      ?? detour(from, targets, pathWidth)
    if (route) return route
    throw new RangeError(`No settlement road from (${from.x}, ${from.y}) on seed ${level.seed}, difficulty ${level.number}`)
  }
}

function straight(a: Point, b: Point): Point[] {
  return roadBetween(a, b, 0)
}

export function battleRoads(level: Level, bearings: readonly Point[] | undefined, roll: ReturnType<typeof random>, junctions: readonly Point[] = []) {
  const { width, height, buildings, towers, guards, fort } = level
  const keep = fort && buildings[fort.keep]
  const bank = fort?.moat ? outerBank : extent + thickness / 2
  const moat = fort && moatGeometry(fort, keep!)
  const sites = [...buildings, ...towers].map((p, i) => ({ p, size: siteSpec(level, i).radius }))
  const clear: Clear = (p, size) => Math.abs(p.x) <= width / 2 && Math.abs(p.y) <= height / 2
    && !protectedGround(level, p.x, p.y, size) && (!moat || !overlapsWater(moat, p.x, p.y, size))
    && sites.every(({ p: site, size: footprint }) => (site.x - p.x) ** 2 + (site.y - p.y) ** 2 >= (footprint + size) ** 2)
  const join = roadPlanner(level, clear, roll)
  const apron = trailWidth + 2
  const gate = fort && { x: fort.gate.x, y: keep!.y + bank + 36 }
  const front = (p: Point, i: number) => ({ x: p.x, y: p.y + sites[i].size + apron + 2 })
  const hub = gate ?? front(buildings[0], 0)
  const trail: Point[] = [hub]
  const paths: Point[] = []

  for (const [i, p] of buildings.entries()) {
    if (p === keep || (!gate && i === 0)) continue
    trail.push(...join(front(p, i), trail, apron))
  }

  for (const { x, y } of bearings ?? [{ x: -1, y: -.08 }, { x: 1, y: -.08 }, { x: -.15, y: 1 }]) {
    const scale = 1 / Math.max(Math.abs(2 * x / width), Math.abs(2 * y / height))
    const edge = { x: x * scale, y: y * scale }
    const pointAt = (offset: number) => ({
      x: edge.x + x * offset / Math.hypot(x, y), y: edge.y + y * offset / Math.hypot(x, y),
    })
    const inlet = pointAt(-58)
    const network = trail.filter(p => Math.abs(p.x) <= width / 2 - 60 && Math.abs(p.y) <= height / 2 - 60)
    trail.push(...join(inlet, network, apron), ...straight(inlet, edge), ...straight(edge, pointAt(256)))
  }

  if (junctions.length) {
    const connections = junctions.filter(p => clear(p, apron))
    if (connections.length) trail.push(...join(hub, connections, apron))
  }

  for (const [i, tower] of towers.entries()) {
    const reserve = guards.find(g => g.reserveFor === i)
    if (!reserve) {
      paths.push(...join(front(tower, buildings.length + i), [...trail, ...paths], pathWidth + 1))
      continue
    }
    const door = recruitDoor(level.race, tower, postRadius(reserve.creature))
    paths.push(...join({ x: reserve.x, y: reserve.y }, [...trail, ...paths], pathWidth + 1), ...straight(door, reserve))
  }

  if (gate && keep) {
    // The gate and bridge share one opening. Stay aligned until inside the courtyard.
    trail.push(...straight(gate, { x: gate.x, y: keep.y + extent / 2 }))
  }
  return { trail, paths }
}
