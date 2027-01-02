import { biomeFor, biomeId, type BiomeProfile } from '../content/biomes.ts'
import { interpolate } from '../contour.ts'
import { mix, random } from '../random.ts'
import type { Level, Point } from '../world.ts'
import type { Town } from '../kingdom.ts'

export const latestLayout = 13
export type WorldLayout = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | typeof latestLayout

export function isCampaignLayout(value: unknown): value is WorldLayout {
  return value === 3 || value === 4 || value === 5 || value === 6 || value === 7 || value === 8 || value === 9 || value === 10 || value === 11 || value === 12 || value === latestLayout
}

export type Location = Pick<Level, 'seed' | 'race' | 'biome'> & Point & {
  town?: Town
  id: number
  col: number
  row: number
  name: string
  kind: 'Farmstead' | 'Village' | 'Town' | 'City' | 'Castle' | 'Stronghold' | 'Fortress' | 'Citadel' | 'Metropolis' | 'Outpost'
  difficulty: number
}

// Pair signed coordinates independently of the 32-bit seed used by the battlefield.
export function identity(col: number, row: number) {
  const x = col < 0 ? -2 * col - 1 : 2 * col
  const y = row < 0 ? -2 * row - 1 : 2 * row
  return (x + y) * (x + y + 1) / 2 + y
}

export { mix }

export function campaignRelief(seed: number) {
  const sample = (x: number, y: number) => mix(seed ^ Math.imul(374761393, x) ^ Math.imul(668265263, y)) / 2 ** 31 - 1
  function smooth(x: number, y: number) {
    const ease = (n: number) => {
      const base = Math.floor(n), fraction = n - base
      return base + fraction * fraction * (3 - 2 * fraction)
    }
    return interpolate(ease(x), ease(y), sample)
  }
  return { smooth }
}

export function siteName({ roots, endings }: BiomeProfile['placeNames'], roll: ReturnType<typeof random>) {
  return roots[roll(roots.length)] + endings[roll(endings.length)]
}

export const namingRoll = (seed: number) => random(seed ^ 0xba7148)

export function capitalSite(seed: number): Location {
  const { id: biome, occupant: race, placeNames } = biomeFor(biomeId.grassland)
  return { id: 0, col: 0, row: 0, x: 0, y: 0, seed, difficulty: 1,
    kind: 'Farmstead', biome, race, name: siteName(placeNames, namingRoll(seed)) }
}
