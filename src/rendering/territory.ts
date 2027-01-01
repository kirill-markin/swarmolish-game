import { mix } from '../generation/campaign-base.ts'
import { segmentIndex, worldStep } from '../generation/world-grid.ts'
import { outskirts, radii } from '../generation/settlement-size.ts'
import type { WorldSite } from '../generation/world-network.ts'
import { projection } from '../world-core.ts'
import { indexLand, type Holdings } from '../town-presence.ts'
import type { Point } from '../world.ts'

export type Territory = Holdings & { path: string }

// Staggered rows form triangles, so a boundary always exits by one other edge.
const step = worldStep / 2
const rowHeight = step * Math.sqrt(3) / 2
// Limit nearest-site ownership to one settlement spacing in open country.
const reach = 4 * worldStep
const stride = 8192
const neighbors = [2, stride + 1, stride - 1, -2, -stride - 1, -stride + 1]

type Site = Pick<WorldSite, 'id' | 'x' | 'y' | 'footprint' | 'wards' | 'giant'>

// Layouts before wards keep their center-only parcels. Each extension claims
// its own ground, leaving the space between arms available to other settlements.
function coreRadius({ wards, giant, footprint }: Site) {
  if ((!wards && !giant) || footprint.scale !== 'metropolis') return 0
  return (wards?.length ? radii.metropolis : footprint.radius) + outskirts.metropolis
}

export function parcelRadius(site: Site) {
  if (!site.wards && !site.giant) return reach + step
  let radius = Math.max(reach, coreRadius(site) + step)
  for (const ward of site.wards ?? []) {
    radius = Math.max(radius, Math.hypot(ward.x - site.x, ward.y - site.y) + ward.radius + step)
  }
  return radius + step
}

// Each spell targets one parcel, including its shared borders with other owned sites.
export function territoryPicker<T extends Site>(sites: readonly T[]) {
  const regions = sites.map(a => ({ a, b: a, radius: parcelRadius(a) }))
  const largest = regions.reduce((r, region) => Math.max(r, region.radius), 0)
  const nearby = segmentIndex(regions, largest, 2 * reach)
  const parcels = new Map<number, { site: T, path: string, contains: ReturnType<typeof indexLand> }>()
  return ({ x, y }: Point) => {
    let selected: ReturnType<typeof parcels.get>
    let distance = Infinity
    for (const { a: site, radius } of nearby(x, y)) {
      const d = (site.x - x) ** 2 + (site.y - y) ** 2
      if (d > radius ** 2 || d > distance) continue
      let parcel = parcels.get(site.id)
      if (!parcel) {
        const local = nearby(site.x, site.y).map(({ a }) => a)
        const { path, edges } = territoryPath(local, new Set([site.id]))
        if (!edges) continue
        parcel = { site, path, contains: indexLand(edges) }
        if (parcels.size >= 32) parcels.clear()
        parcels.set(site.id, parcel)
      }
      if (!parcel.contains(x, y)) continue
      distance = d
      selected = parcel
    }
    return selected
  }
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

type Claim = { a: Point, b: Point, radius: number, weight: number }

// Use power distance to favor a district inside its footprint. Keep a margin
// for the staggered grid and the smoothing of the projected border.
export function territoryPath(sites: readonly Site[], owned: ReadonlySet<number>): Territory {
  if (!owned.size) return { path: '' }
  const allied: Claim[] = [], rivals: Claim[] = []
  for (const site of sites) {
    const claims = owned.has(site.id) ? allied : rivals
    const core = coreRadius(site)
    claims.push({ a: site, b: site, radius: Math.max(reach, core + step), weight: core ** 2 })
    if (!site.wards) continue
    for (const ward of site.wards) {
      claims.push({ a: ward, b: ward, radius: ward.radius + step, weight: ward.radius ** 2 })
    }
  }
  const enemies = segmentIndex(rivals, 0, reach)
  const land = new Set<number>()
  for (const { a: site, radius, weight } of allied) {
    for (let j = Math.ceil((site.y - radius) / rowHeight); j * rowHeight <= site.y + radius; j++) {
      const y = j * rowHeight
      const start = 2 * Math.floor((site.x - radius) / step) + (j & 1)
      for (let i = start; i * step / 2 <= site.x + radius; i += 2) {
        const x = i * step / 2, key = j * stride + i
        const d = (x - site.x) ** 2 + (y - site.y) ** 2
        if (d > radius ** 2 || land.has(key)) continue
        if (!enemies(x, y).some(enemy => {
          const other = (x - enemy.a.x) ** 2 + (y - enemy.a.y) ** 2
          return other <= enemy.radius ** 2 && other - enemy.weight < d - weight
        })) land.add(key)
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
    }
    path += 'Z'
  }
  return { path, edges }
}
