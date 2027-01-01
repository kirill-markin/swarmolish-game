import type { WorldSite } from '../generation/world-network.ts'
import { settlement } from '../generation/settlement-size.ts'
import { townKind } from '../generation/town.ts'
import { segmentIndex } from '../generation/world-grid.ts'
import { projection } from '../world-core.ts'

export const labelZoom = .075
const markerZoom = { farm: .045, village: .035, town: .025, city: 0, citadel: 0, metropolis: 0 }
const smallestWidth = 26
const largestWidth = 80
const clearance = 20

type MarkerSite = Pick<WorldSite, 'id' | 'x' | 'y' | 'seed' | 'difficulty' | 'footprint' | 'race' | 'kind' | 'town'>

export function ownedMarker(site: MarkerSite) {
  const { town } = site
  const kind = town ? townKind(town.level) : 'Farmstead'
  return { ...site, ...settlement(kind), race: town?.race ?? site.race, difficulty: town?.level ?? 0 }
}

export function markerLayout(sites: readonly MarkerSite[]) {
  const landmarks = sites.filter(site => !markerZoom[site.footprint.scale])
  // Keep the whole map on one scale while the planner is still rating landmarks.
  const rated = landmarks.every(site => site.difficulty > 0)
  const peak = Math.max(0, ...landmarks.map(site => site.difficulty))
  const widths = new Map<number, number>()
  const nearby = segmentIndex(landmarks.map(({ id, x, y, difficulty, footprint: { scale } }) => {
    const point = { x, y: y * projection }
    const width = rated ? smallestWidth + (largestWidth - smallestWidth) * (difficulty / peak) ** 1.1
      : scale === 'metropolis' ? 72 : scale === 'citadel' ? 36 : 30
    widths.set(id, width)
    const gap = width + clearance
    return { a: point, b: point, gap, radius: gap / markerZoom.town }
  }), 0, (largestWidth + clearance) / markerZoom.town)
  const thresholds = new Map<number, number>()
  for (const site of sites) {
    const start = markerZoom[site.footprint.scale]
    if (!start) continue
    // Stagger each tier by seed so panning never changes which neighbors appear.
    let zoom = start + .01 * site.seed / 2 ** 32
    const y = site.y * projection
    for (const { a, gap } of nearby(site.x, y)) {
      zoom = Math.max(zoom, gap / Math.hypot(a.x - site.x, a.y - y))
    }
    thresholds.set(site.id, Math.min(zoom, labelZoom))
  }
  return { widths, thresholds }
}
