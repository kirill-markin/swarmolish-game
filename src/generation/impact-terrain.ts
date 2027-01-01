import { ground, type Ground } from '../content/ground.ts'
import { distanceToSegmentSquared, tile } from '../terrain.ts'
import type { Point } from '../world.ts'
import { districtReserve, protectedRadius } from './settlement-size.ts'
import { segmentIndex } from './world-grid.ts'
import type { WorldSite } from './world-network.ts'
import { hitBy, innerFraction, intersectsDisk, scarOutline, touches, type Scar } from './scars.ts'

type Reserve = Point & { radius: number }
export type Footprint = Scar & { islands: readonly Reserve[] }

export function affectedLand(area: Footprint, x: number, y: number, margin: number) {
  if (area.destroyed) {
    if (!margin) return hitBy(area, x, y)
    if (margin > 0) return intersectsDisk(area, x, y, margin)
    const interior = area.radius * innerFraction + margin
    if (interior > 0 && (area.x - x) ** 2 + (area.y - y) ** 2 <= interior ** 2) return true
    if (!hitBy(area, x, y)) return false
    const p = { x, y }
    return scarOutline(area).every((a, i, points) =>
      distanceToSegmentSquared(p, a, points[(i + 1) % points.length]) >= margin * margin)
  }
  if ((area.x - x) ** 2 + (area.y - y) ** 2 > (area.radius + margin) ** 2) return false
  for (const island of area.islands) {
    if ((island.x - x) ** 2 + (island.y - y) ** 2 < (island.radius - margin) ** 2) return false
  }
  return true
}

export function impactAt(areas: readonly Footprint[], x: number, y: number, margin: number) {
  for (let i = areas.length - 1; i >= 0; i--) {
    if (affectedLand(areas[i], x, y, margin)) return areas[i]
  }
}

// Each worker derives the same sparse mask from the original seed and the ordered casts.
export function impactTerrain(sites: readonly WorldSite[], initial: readonly Scar[]) {
  const areas: Footprint[] = []
  const lost = new Set<number>()
  const size = 4096
  const byPoint = segmentIndex<Footprint & { a: Point, b: Point }>([], size / 2, size)
  function reserves() {
    const lots = sites.map(site => ({ a: site, b: site, ...districtReserve(site) }))
    return { lots, near: segmentIndex(lots, size, size) }
  }
  let districts: ReturnType<typeof reserves> | undefined
  function legacyIslands(scar: Scar) {
    districts ??= reserves()
    const islands: Reserve[] = []
    const candidates = scar.radius <= size ? districts.near(scar.x, scar.y) : districts.lots
    for (const reserve of candidates) {
      const { a: site, base, ordinary } = reserve
      if (lost.has(site.id)) continue
      if (hitBy(scar, site.x, site.y)) {
        lost.add(site.id)
        continue
      }
      const distance2 = (site.x - scar.x) ** 2 + (site.y - scar.y) ** 2
      // Older lakes may already cover the extra land a settlement would need.
      if (scar.reserveGrowth !== 2 && scar.spell === 'moonfall' && distance2 < (reserve.radius + scar.radius) ** 2) {
        if (!scar.reserveGrowth && ordinary > base && distance2 < (ordinary + scar.radius) ** 2) site.floodedEdge = true
        delete site.capitalPotential
      }
      const radius = protectedRadius(site, reserve, scar)
      if (distance2 < (radius + scar.radius) ** 2) islands.push({ x: site.x, y: site.y, radius })
    }
    return islands
  }
  function add(scar: Scar) {
    const islands = scar.destroyed ? [] : legacyIslands(scar)
    for (const id of scar.destroyed ?? []) lost.add(id)
    const area = { ...scar, islands, a: scar, b: scar }
    areas.push(area)
    byPoint.add(area)
  }
  for (const scar of initial) add(scar)

  function crop(left: number, top: number, right: number, bottom: number) {
    if (!areas.length) return areas
    const list = right - left <= size && bottom - top <= size ? byPoint((left + right) / 2, (top + bottom) / 2) : areas
    return list.filter(s => touches(s, left, top, right, bottom))
  }

  function apply(origin: Point, bounds: { width: number, height: number }, cells: Ground[]) {
    const left = origin.x - bounds.width / 2, top = origin.y - bounds.height / 2
    const local = crop(left, top, left + bounds.width, top + bounds.height)
    for (const area of local) {
      const first = Math.max(0, Math.floor((area.x - area.radius - left) / tile))
      const last = Math.min(bounds.width / tile, Math.ceil((area.x + area.radius - left) / tile))
      const start = Math.max(0, Math.floor((area.y - area.radius - top) / tile))
      const end = Math.min(bounds.height / tile, Math.ceil((area.y + area.radius - top) / tile))
      for (let j = start; j < end; j++) {
        const y = top + (j + .5) * tile
        for (let i = first; i < last; i++) {
          const x = left + (i + .5) * tile
          if (affectedLand(area, x, y, 0)) cells[j * (bounds.width / tile) + i] = area.spell === 'moonfall' ? ground.water : ground.ash
        }
      }
    }
    return local
  }
  return { add, lost, crop, apply, get footprints(): readonly Footprint[] { return areas },
    get revision() { return areas.length }, at: (x: number, y: number, margin: number) => impactAt(byPoint(x, y), x, y, margin) }
}
