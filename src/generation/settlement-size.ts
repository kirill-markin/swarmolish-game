import type { Location } from './campaign-base.ts'
import { openingSize } from './opening-level.ts'

type Kind = Location['kind']
const scales = {
  Farmstead: 'farm', Village: 'village', Town: 'town', Castle: 'town', Stronghold: 'town',
  City: 'city', Fortress: 'city', Citadel: 'citadel',
} as const satisfies Record<Kind, string>

export const radii = { farm: 96, village: 156, town: 228, city: 300, citadel: 408 }
const outskirts = { farm: 72, village: 144, town: 132, city: 132, citadel: 132 }
export const approachMargin = 96

export function settlement(kind: Kind) {
  const scale = scales[kind]
  return { kind, footprint: { scale, radius: radii[scale] } }
}

// Survey may inset the streets on steep ground. Until then reserve the full crop.
export function districtBounds({ id, kind }: Pick<Location, 'id' | 'kind'>) {
  if (!id) return openingSize
  const { scale, radius } = settlement(kind).footprint
  const width = 2 * (radius + outskirts[scale] + approachMargin)
  return { width, height: width }
}
