import { identity, mix, type Location } from './campaign-base.ts'
import { openingSize } from './opening-level.ts'

type Kind = Location['kind']
const scales = {
  Farmstead: 'farm', Village: 'village', Town: 'town', Castle: 'town', Stronghold: 'town',
  City: 'city', Fortress: 'city', Citadel: 'citadel', Metropolis: 'metropolis', Outpost: 'town',
} as const satisfies Record<Kind, string>

export const radii = { farm: 96, village: 156, town: 228, city: 300, citadel: 408, metropolis: 1128 }
const outskirts = { farm: 72, village: 144, town: 144, city: 144, citadel: 192, metropolis: 264 }
export const approachMargin = 96
export const metropolisReserve = radii.metropolis + outskirts.metropolis + approachMargin
export const metropolisSpacing = radii.metropolis + outskirts.metropolis + radii.citadel + outskirts.citadel

export function settlement(kind: Kind) {
  const scale = scales[kind]
  return { kind, footprint: { scale, radius: radii[scale] } }
}

// Only local scale and seed select the defense mix. The map scores the resulting layout.
const tiers = { farm: [3, 4], village: [5, 8], town: [9, 15], city: [18, 25], citadel: [25, 35], metropolis: [40, 50] } as const

export function defenseTier({ id, kind, seed }: Location) {
  if (id === identity(-1, 0)) return 2
  const [low, high] = tiers[scales[kind]]
  return low + mix(seed ^ 0x7d13) % (high - low + 1)
}

export function wantsOutwork({ kind, seed }: Pick<Location, 'kind' | 'seed'>) {
  const chance = kind === 'Metropolis' ? 70 : kind === 'Citadel' ? 35 : kind === 'Fortress' ? 10 : 0
  return chance > 0 && mix(seed ^ 0x71af51) % 100 < chance
}

// Survey may inset the streets on steep ground. Until then reserve the full crop.
export function districtBounds({ id, kind, outworkReserve }: Pick<Location, 'id' | 'kind'> & { outworkReserve?: number }) {
  if (!id) return openingSize
  const { scale, radius } = settlement(kind).footprint
  const width = 2 * (radius + outskirts[scale] + (outworkReserve ?? 0) + approachMargin)
  return { width, height: width }
}
