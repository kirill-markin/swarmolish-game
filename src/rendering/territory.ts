import { mix } from '../generation/campaign-base.ts'
import { segmentIndex, worldStep } from '../generation/world-grid.ts'
import type { AtlasBounds } from '../input/atlas.ts'
import { projection } from '../world-core.ts'
import type { Holdings } from '../town-presence.ts'
import type { Point } from '../world.ts'

export type Territory = Holdings & { path: string, bounds: AtlasBounds | undefined }

// Staggered rows form triangles, so a boundary always exits by one other edge.
const step = worldStep / 2
const rowHeight = step * Math.sqrt(3) / 2
// Limit nearest-site ownership to one settlement spacing in open country.
const reach = 4 * worldStep
const stride = 8192
const neighbors = [2, stride + 1, stride - 1, -2, -stride - 1, -stride + 1]

// Until the planner finishes, allow one extra step for edge midpoints and jitter.
export function pendingTerritoryBounds(sites: Iterable<Point>): AtlasBounds | undefined {
  const radius = reach + step
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const { x, y } of sites) {
    left = Math.min(left, x - radius)
    top = Math.min(top, (y - radius) * projection)
    right = Math.max(right, x + radius)
    bottom = Math.max(bottom, (y + radius) * projection)
  }
  return left === Infinity ? undefined : { left, top, right, bottom }
}

function midpoint(edge: number) {
  // Edge keys are the sum of their endpoints, in half-column units.
  const row = Math.round(edge / stride)
  const x = (edge - row * stride) * step / 4
  const y = row * rowHeight / 2
  const noise = mix(edge)
  return { x: x + noise % 65 - 32, y: y + (noise >>> 8) % 65 - 32 }
}

function projectedVertex(points: Point[], i: number) {
  const a = points.at(i - 1)!, b = points[i], c = points[(i + 1) % points.length]
  const x = (a.x + 2 * b.x + c.x) / 4, y = (a.y + 2 * b.y + c.y) / 4
  return { x: Math.round(x), y: Math.round(y * projection) }
}

export function territoryPath(sites: readonly (Point & { id: number })[], owned: ReadonlySet<number>): Territory {
  if (!owned.size) return { path: '', bounds: undefined }
  const enemies = segmentIndex(sites.filter(site => !owned.has(site.id))
    .map(a => ({ a, b: a, radius: reach })), 0, reach)
  const land = new Set<number>()
  for (const site of sites) {
    if (!owned.has(site.id)) continue
    for (let j = Math.ceil((site.y - reach) / rowHeight); j * rowHeight <= site.y + reach; j++) {
      const y = j * rowHeight
      const start = 2 * Math.floor((site.x - reach) / step) + (j & 1)
      for (let i = start; i * step / 2 <= site.x + reach; i += 2) {
        const x = i * step / 2, key = j * stride + i
        const d = (x - site.x) ** 2 + (y - site.y) ** 2
        if (d > reach ** 2 || land.has(key)) continue
        if (!enemies(x, y).some(({ a }) => (x - a.x) ** 2 + (y - a.y) ** 2 < d)) land.add(key)
      }
    }
  }

  // Follow each triangle from an owned-to-unowned edge to its other crossing.
  const next = new Map<number, number>()
  for (const a of land) {
    for (let i = 0; i < neighbors.length; i++) {
      const b = a + neighbors[i]
      if (land.has(b)) continue
      const c = a + neighbors[(i + 1) % neighbors.length]
      next.set(a + b, c + (land.has(c) ? b : a))
    }
  }

  const edges = new Int32Array(next.size * 4)
  let offset = 0
  let path = ''
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const start of next.keys()) {
    const points: Point[] = []
    let edge = start
    do {
      const end = next.get(edge)!
      next.delete(edge)
      points.push(midpoint(edge))
      edge = end
    } while (edge !== start)
    let previous = projectedVertex(points, points.length - 1)
    for (let i = 0; i < points.length; i++) {
      const vertex = projectedVertex(points, i)
      const { x, y } = vertex
      edges[offset++] = previous.x
      edges[offset++] = previous.y / projection
      edges[offset++] = x
      edges[offset++] = y / projection
      previous = vertex
      path += (i ? 'L' : 'M') + x + ',' + y
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
    path += 'Z'
  }
  return { path, edges, bounds: path ? { left, top, right, bottom } : undefined }
}
