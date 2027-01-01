import { distanceToSegmentSquared } from '../terrain.ts'
import type { Point } from '../world.ts'
import { districtReserve, giantReserve } from './settlement-size.ts'
import type { Segment } from './world-grid.ts'
import type { RoadPiece, WorldSite } from './world-network.ts'
import type { Ridge } from './world-scenery.ts'

function side(a: Point, b: Point, p: Point) {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
}

function clear(p: Point, q: Point, { a, b, radius }: Segment, margin: number) {
  const width = margin + radius
  if (Math.max(p.x, q.x) + width < Math.min(a.x, b.x) || Math.min(p.x, q.x) - width > Math.max(a.x, b.x)
    || Math.max(p.y, q.y) + width < Math.min(a.y, b.y) || Math.min(p.y, q.y) - width > Math.max(a.y, b.y)) return true
  const gap = width ** 2
  return distanceToSegmentSquared(p, a, b) > gap && distanceToSegmentSquared(q, a, b) > gap
    && distanceToSegmentSquared(a, p, q) > gap && distanceToSegmentSquared(b, p, q) > gap
    && (side(a, b, p) * side(a, b, q) >= 0 || side(p, q, a) * side(p, q, b) >= 0)
}

// Keep the outlet straight up to the district edge so the ring road has one dry crossing.
export function cityRiver(site: WorldSite, rivers: readonly Segment[], sites: readonly WorldSite[],
  roads: readonly Segment[], ridges: readonly Ridge[]): Segment[] {
  const lake = site.landmark
  if (!lake) return []
  const length = Math.hypot(lake.x - site.x, lake.y - site.y)
  const dx = (lake.x - site.x) / length, dy = (lake.y - site.y) / length
  const start = { x: lake.x, y: lake.y }
  const outlet = { x: site.x + dx * (giantReserve + 46), y: site.y + dy * (giantReserve + 46) }
  const range = 3000
  const candidates = rivers.flatMap(({ b }) => {
    const distance = (b.x - outlet.x) ** 2 + (b.y - outlet.y) ** 2
    if (distance > range ** 2 || (b.x - outlet.x) * dx + (b.y - outlet.y) * dy <= 0) return []
    return [{ b, distance }]
  }).sort((a, b) => a.distance - b.distance)
  if (!candidates.length) return []
  const near = (p: Point, radius: number) => (p.x - outlet.x) ** 2 + (p.y - outlet.y) ** 2 < (range + radius + 128) ** 2
  const protectedLand = sites.filter(s => s.id !== site.id && near(s, giantReserve))
    .map(s => ({ x: s.x, y: s.y, radius: districtReserve(s).radius }))
  const rocks = ridges.filter(r => near(r, r.radius))
  const paths = roads.filter(({ a, b }) => distanceToSegmentSquared(outlet, a, b) < (range + 128) ** 2)
  function free(a: Point, b: Point) {
    return protectedLand.every(p => distanceToSegmentSquared(p, a, b) > (p.radius + 48) ** 2)
      && rocks.every(r => distanceToSegmentSquared(r, a, b) > (r.radius + 64) ** 2)
      && paths.every(road => clear(a, b, road, 56))
  }
  if (!free(start, outlet)) return []
  for (const { b: mouth, distance } of candidates) {
    const steps = Math.ceil(Math.sqrt(distance) / 96)
    const path = [{ a: start, b: outlet, radius: 21 }]
    let a = outlet
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const bend = Math.min(90, steps * 9) * Math.sin(t * Math.PI) * Math.sin(7 * t + site.seed % 61)
      const b = i === steps ? mouth : {
        x: outlet.x + t * (mouth.x - outlet.x) - dy * bend,
        y: outlet.y + t * (mouth.y - outlet.y) + dx * bend,
      }
      if (!free(a, b)) break
      path.push({ a, b, radius: 21 + 5 * t })
      if (i === steps) return path
      a = b
    }
  }
  return []
}

export function cityBridges(site: WorldSite): RoadPiece[] {
  const lake = site.landmark, reach = site.channel?.[0]
  if (!lake || !reach) return []
  const length = Math.hypot(reach.b.x - lake.x, reach.b.y - lake.y)
  const dx = (reach.b.x - lake.x) / length, dy = (reach.b.y - lake.y) / length
  const landing = (offset: number) => ({
    x: lake.x + dx * (lake.radius + 100) - dy * offset,
    y: lake.y + dy * (lake.radius + 100) + dx * offset,
  })
  // Include the corner of the largest ground unit and the half-cell snap on diagonal crossings.
  return [{ a: landing(-80), b: landing(80), radius: 34, surface: 'gravel', bridge: true, local: true }]
}

export function cityChannelClear(site: WorldSite, a: Point, b: Point, margin: number) {
  const reach = site.channel?.[0]
  return !reach || clear({ x: site.x + a.x, y: site.y + a.y }, { x: site.x + b.x, y: site.y + b.y }, reach, margin)
}
