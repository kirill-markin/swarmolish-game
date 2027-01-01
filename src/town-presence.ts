import type { Point } from './world.ts'
import type { Town } from './kingdom.ts'
import type { Ability } from './progression.ts'
import { segmentIndex, worldStep, type Segment } from './generation/world-grid.ts'
import { distanceToSegmentSquared } from './terrain.ts'
import { wizardRadius } from './wizard.ts'

type Road = { a: number, b: number, points: Float32Array }
export type Holdings = { edges?: Int32Array, roads?: Road[] }
type PresenceCircle = Point & { radius: number }
export type PresenceField = {
  centers: PresenceCircle[]
  roads?: Float32Array[]
  edges?: Int32Array
  towers: boolean
  empire: boolean
}
export type Presence = ReturnType<typeof indexPresence>
export const roadRadius = worldStep / 2

export function townPresence(towns: readonly Town[], sites: ReadonlyMap<number, Point>, abilities?: ReadonlySet<Ability>, holdings?: Holdings) {
  const scale = abilities?.has('greaterInfluence') ? 2 : 1
  const centers = towns.map(({ id, level }) => {
    const { x, y } = sites.get(id)!
    return { x, y, radius: scale * (wizardRadius + 64 * Math.ceil(Math.sqrt(level))) }
  })
  let roads: PresenceField['roads']
  if (abilities?.has('royalRoads') && holdings?.roads) {
    const developed = new Set(towns.map(t => t.id))
    roads = holdings.roads.filter(({ a, b }) => developed.has(a) && developed.has(b)).map(road => road.points)
  }
  const empire = !!abilities?.has('empireOfMagic')
  const edges = empire || abilities?.has('borderlands') ? holdings?.edges : undefined
  return indexPresence({ centers, roads, edges, empire, towers: !!abilities?.has('arcaneTowers') })
}

export function indexPresence(field: PresenceField) {
  const { centers, roads, edges, towers, empire } = field
  const nearby = segmentIndex(centers.map(p => ({ a: p, b: p, radius: p.radius })), 0, wizardRadius)
  const land = edges && indexLand(edges)
  const pieces: Segment[] = []
  if (roads) for (const points of roads) {
    let a = { x: points[0], y: points[1] }
    for (let i = 2; i < points.length; i += 2) {
      const b = { x: points[i], y: points[i + 1] }
      pieces.push({ a, b, radius: roadRadius })
      a = b
    }
  }
  const routes = pieces.length && segmentIndex(pieces, 0)
  function inTown(x: number, y: number) {
    for (const { a, radius } of nearby(x, y)) {
      if ((x - a.x) ** 2 + (y - a.y) ** 2 <= radius ** 2) return true
    }
    return false
  }
  function covers(x: number, y: number) {
    if (inTown(x, y) || land?.(x, y)) return true
    if (routes) for (const { a, b } of routes(x, y)) {
      if (distanceToSegmentSquared({ x, y }, a, b) <= roadRadius ** 2) return true
    }
    return false
  }
  function casts({ x, y }: Point, legendary?: boolean) {
    if (empire) return inTown(x, y) || !!land?.(x, y)
    return !legendary && towers && inTown(x, y)
  }
  return { field, covers, casts, active: !!(centers.length || edges?.length) }
}

// The planner supplies the exact dashed map perimeter. Test only edges in the
// current horizontal strip and reuse the answer for cells clear of a boundary.
export function indexLand(edges: Int32Array) {
  const step = worldStep / 2
  const rows = new Map<number, number[]>()
  for (let i = 0; i < edges.length; i += 4) {
    const a = Math.floor(edges[i + 1] / step), b = Math.floor(edges[i + 3] / step)
    for (let row = Math.min(a, b); row <= Math.max(a, b); row++) {
      let strip = rows.get(row)
      if (!strip) rows.set(row, strip = [])
      strip.push(i)
    }
  }
  const cells = new Map<number, boolean>()
  return (x: number, y: number) => {
    const col = Math.floor(x / step), row = Math.floor(y / step)
    const key = row * 8192 + col
    const saved = cells.get(key)
    if (saved !== undefined) return saved
    const strip = rows.get(row)
    if (!strip) return false
    const left = col * step, right = left + step
    let inside = false, clear = true
    for (const i of strip) {
      const ax = edges[i], ay = edges[i + 1], bx = edges[i + 2], by = edges[i + 3]
      if (ax < left && bx < left) continue
      if (ax <= right || bx <= right) clear = false
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) inside = !inside
    }
    if (clear) cells.set(key, inside)
    return inside
  }
}
