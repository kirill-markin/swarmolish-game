import type { Point } from '../world.ts'
import type { Location } from './campaign.ts'
import { random } from '../random.ts'

export type Road = { a: Location, b: Location, via: Point, cost: number, barrier: boolean }
export function along({ a, b, via }: Road, t: number) {
  const u = 1 - t
  return {
    x: u * u * a.x + 2 * t * u * via.x + t * t * b.x,
    y: u * u * a.y + 2 * t * u * via.y + t * t * b.y,
  }
}

export const ridge = .48
export const shore = -.46

export function roadSurface(road: Road, river: (x: number, y: number) => number) {
  const points = Array.from({ length: 65 }, (_, i) => along(road, i / 64))
  const bridges: Point[][] = [], ground: Point[][] = []
  let start = 0, bank = 0
  let wet = false
  for (let i = 1; i < points.length; i++) {
    const { x, y } = points[i]
    const depth = river(x, y)
    if (depth >= -5) wet ||= depth > 0
    else {
      if (wet) {
        ground.push(points.slice(start, bank + 1))
        bridges.push(points.slice(bank, i + 1))
        start = i
      }
      bank = i
      wet = false
    }
  }
  ground.push(points.slice(start))
  return { bridges, ground }
}

function survey(a: Location, b: Location, height: (x: number, y: number) => number, river: (x: number, y: number) => number) {
  const roll = random(a.seed ^ b.seed)
  const dx = b.x - a.x, dy = b.y - a.y
  const cost = Math.hypot(dx, dy) / 150 + roll(100) / 100
  let best: Road | undefined
  for (const bend of [(roll(31) - 15) / 100, -.38, .38]) {
    const via = { x: a.x + dx / 2 - bend * dy, y: a.y + dy / 2 + bend * dx }
    const route = { a, b, via, cost: cost + Math.abs(bend), barrier: false }
    for (let i = 2; i < 19; i++) {
      const { x, y } = along(route, i / 20)
      const z = height(x, y)
      route.cost += .10 * Math.abs(z)
      if (z > ridge || z < shore) {
        route.barrier = true
        route.cost += 1.8 + Math.abs(z)
      }
      if (river(x, y) > -2) {
        route.barrier = true
        route.cost += 2.8
      }
    }
    if (!best || route.cost < best.cost) best = route
  }
  return best!
}

// Each district owns its internal roads and the passes on its east and south edges.
// Both sides look up the same district, regardless of exploration order.
export const district = 7
const half = Math.floor(district / 2)
const region = (n: number) => Math.floor((n + half) / district)

export function network(at: (x: number, y: number) => Location, neighbors: (site: Location) => Location[],
  height: (x: number, y: number) => number, river: (x: number, y: number) => number, trail: Location[]) {
  const cache = new Map<string, Map<number, Road[]>>()
  const opening = new Set(trail.slice(0, -1).map(s => s.id))
  const exit = trail.at(-1)!

  function build(cx: number, cy: number) {
    const links = new Map<number, Road[]>()
    const components = new Map<number, number>()
    function root(id: number): number {
      const parent = components.get(id)
      return parent === undefined ? id : root(parent)
    }
    function link(road: Road) {
      const { a, b } = road
      const x = root(a.id), y = root(b.id)
      if (x !== y) components.set(x, y)
      for (const site of [a, b]) {
        if (!links.has(site.id)) links.set(site.id, [])
        links.get(site.id)!.push(road)
      }
    }
    if (cx === 0 && cy === 0) {
      for (let i = 1; i < trail.length; i++) link(survey(trail[i - 1], trail[i], height, river))
    }
    const inside: Road[] = [], east: Road[] = [], south: Road[] = []
    for (let j = -half; j <= half; j++) {
      for (let i = -half; i <= half; i++) {
        const a = at(cx * district + i, cy * district + j)
        if (opening.has(a.id)) continue
        for (const b of neighbors(a)) {
          if (opening.has(b.id)) continue
          const dx = region(b.col) - cx, dy = region(b.row) - cy
          if (dx < 0 || dy < 0 || dx + dy > 1 || (!dx && !dy && a.id > b.id)) continue
          const road = survey(a, b, height, river)
          if (dx) east.push(road)
          else if (dy) south.push(road)
          else if (a.id === exit.id || b.id === exit.id) link(road)
          else inside.push(road)
        }
      }
    }
    // Kruskal keeps a path to every site. Cut a pass only when no easier path exists.
    const byCost = (a: Road, b: Road) => a.cost - b.cost
    for (const road of inside.sort(byCost)) {
      const { a, b, barrier } = road
      if (root(a.id) !== root(b.id) || (!barrier && (a.seed ^ b.seed) % 8 === 0)) link(road)
    }
    for (const border of [east, south]) {
      const [pass, ...others] = border.sort(byCost)
      link(pass)
      const extra = others.find(r => !r.barrier && Math.hypot(r.a.x - pass.a.x, r.a.y - pass.a.y) > 280)
      if (extra) link(extra)
    }
    return links
  }

  function roads(site: Location) {
    const x = region(site.col), y = region(site.row)
    function from(cx: number, cy: number) {
      const key = cx + ',' + cy
      if (!cache.has(key)) {
        if (cache.size >= 48) cache.delete(cache.keys().next().value!)
        cache.set(key, build(cx, cy))
      }
      return cache.get(key)!.get(site.id) ?? []
    }
    const routes = [...from(x, y)]
    if (site.col === x * district - half) routes.push(...from(x - 1, y))
    if (site.row === y * district - half) routes.push(...from(x, y - 1))
    return routes
  }
  return roads
}
