import { grandBlock } from '../city-wall.ts'
import { identity, mix, type Location, type WorldLayout } from './campaign-base.ts'
import { openingSize } from './opening-level.ts'
import { maxTownCapacity, ordinaryTownCapacity, townKind } from './town.ts'
import type { Point } from '../world.ts'
import type { Scar } from './scars.ts'
import type { WorldSite } from './world-network.ts'

type Kind = Location['kind']
const scales = {
  Farmstead: 'farm', Village: 'village', Town: 'town', Castle: 'town', Stronghold: 'town',
  City: 'city', Fortress: 'city', Citadel: 'citadel', Metropolis: 'metropolis', Outpost: 'town',
} as const satisfies Record<Kind, string>

export const radii = { farm: 96, village: 156, town: 228, city: 300, citadel: 408, metropolis: 1368 }
export const outskirts = { farm: 72, village: 144, town: 144, city: 144, citadel: 192, metropolis: 264 }
export const approachMargin = 96
export const metropolisCapacity = 320
export const regionalCapacity = 450
export const giantCapacity = 650
export const fortifiedRegionalCapacity = 520
export const fortifiedGiantCapacity = 850
export const giantRadius = 1944
export const giantReserve = giantRadius + outskirts.metropolis + approachMargin
export const giantSide = 2 * giantReserve

export function metropolisSize(layout: WorldLayout) {
  const radius = layout >= 6 ? radii.metropolis : 1128
  const edge = radius + outskirts.metropolis
  return {
    radius, reserve: edge + approachMargin, spacing: edge + radii.citadel + outskirts.citadel,
    block: layout >= 6 ? grandBlock : [42, 40] as const,
    aspects: layout >= 6 ? 6 : 5,
  }
}

export function cityCapacity(site: WorldSite) {
  if (site.giant) return site.fortified ? fortifiedGiantCapacity : giantCapacity
  if (site.landmark) return site.fortified ? fortifiedRegionalCapacity : regionalCapacity
  return metropolisCapacity
}

export function inDistrict(site: WorldSite, p: Point, margin: number) {
  if (!site.giant || p.x ** 2 + p.y ** 2 <= (radii.metropolis + outskirts.metropolis - margin) ** 2) return true
  return site.wards?.some(w => (site.x + p.x - w.x) ** 2 + (site.y + p.y - w.y) ** 2 <= (w.radius - margin) ** 2)
}

export function settlement(kind: Kind) {
  const scale = scales[kind]
  return { kind, footprint: { scale, radius: radii[scale] } }
}

// The original site continues to define the world's coast, ridges and road network.
export function builtSite(site: WorldSite): WorldSite {
  const { town } = site
  if (!town) return site
  const kind = townKind(town.level)
  const { footprint } = kind === 'Metropolis' ? site : settlement(kind)
  return { ...site, kind, footprint, race: town.race, starterVillage: undefined, openingVillage: undefined,
    ...(kind !== site.kind && { giant: undefined, wards: undefined, landmark: undefined, channel: undefined }),
    outworkReserve: kind === site.kind ? site.outworkReserve : undefined }
}

const tiers = { farm: [3, 4], village: [5, 8], town: [9, 15], city: [18, 25], citadel: [25, 35], metropolis: [40, 50] } as const

export function defenseTier({ id, kind, seed, town }: Location) {
  if (town) {
    const [low, high] = tiers[scales[kind]]
    return town.level <= 4 ? town.level : town.level === 8 || town.level === 256 ? low : high
  }
  if (id === identity(-1, 0)) return 2
  const [low, high] = tiers[scales[kind]]
  return low + mix(seed ^ 0x7d13) % (high - low + 1)
}

export function wantsOutwork({ kind, seed }: Pick<Location, 'kind' | 'seed'>) {
  const chance = kind === 'Metropolis' ? 70 : kind === 'Citadel' ? 35 : kind === 'Fortress' ? 10 : 0
  return chance > 0 && mix(seed ^ 0x71af51) % 100 < chance
}

// Survey may inset the streets on steep ground. Until then reserve the full crop.
export function districtBounds({ id, kind, footprint, outworkReserve, town, bank, cliff }: Pick<Location, 'id' | 'kind' | 'town'> & {
  footprint?: { radius: number }, outworkReserve?: number, bank?: WorldSite['bank'], cliff?: true
}) {
  if (!id && !town) return openingSize
  const current = town ? townKind(town.level) : kind
  const scale = scales[current]
  const radius = current === kind && footprint ? footprint.radius : radii[scale]
  const edge = radius + outskirts[scale] + (current === kind ? outworkReserve ?? 0 : 0)
  // Keep the crossing, both landings and the mountain wall inside the district.
  const width = 2 * (Math.max(edge, town && (bank || cliff) ? 300 : 0) + approachMargin)
  return { width, height: width }
}

// Replaying an impact must protect the same shoreline at every growth stage.
export function districtReserve(site: WorldSite) {
  const original = districtBounds({ ...site, town: undefined })
  const reach = (level: number) => districtBounds({ ...site, town: { id: site.id, race: site.race, level } }).width / 2
  const base = Math.max(original.width, original.height) / 2
  const ordinary = Math.max(base, reach(ordinaryTownCapacity(site)))
  return { base, ordinary, radius: site.capitalPotential ? Math.max(base, reach(maxTownCapacity(site))) : ordinary }
}

export function protectedRadius(site: WorldSite, reserve: ReturnType<typeof districtReserve>, impact: Scar) {
  if (!impact.reserveGrowth || site.floodedEdge) return reserve.base
  return impact.reserveGrowth === 2 && site.capitalPotential ? reserve.radius : reserve.ordinary
}
