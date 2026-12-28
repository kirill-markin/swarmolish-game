import { biomeId, type Biome } from './biomes.ts'
import { guardSpec } from './units.ts'

export type Race = 'humans' | 'demons'
export type Tier = 0 | 1 | 2
type Defender = Readonly<{ name: string, speed: number, ticks: number }>
type RaceSpec = Readonly<{
  contentId: number // Keep this ID when renaming the faction.
  name: string
  homeland: Biome
  defenders: readonly [Defender, Defender, Defender]
}>

function defenderRank(race: Race, tier: Tier): Defender {
  const { name, body: { speed }, strike: { ticks } } = guardSpec(race, tier)
  return { name, speed, ticks }
}

export const races = {
  humans: {
    contentId: 52749,
    name: 'Humans', homeland: biomeId.grassland,
    defenders: [defenderRank('humans', 0), defenderRank('humans', 1), defenderRank('humans', 2)],
  },
  demons: {
    contentId: 14373,
    name: 'Demons', homeland: biomeId.inferno,
    defenders: [defenderRank('demons', 0), defenderRank('demons', 1), defenderRank('demons', 2)],
  },
} as const satisfies Record<Race, RaceSpec>

export function workerJob(race: Race): string {
  return race === 'humans'
    ? 'With an ally in reach on the far side, a Peasant doubles damage to troops and deals 50% more damage to wooden buildings.'
    : 'Slip into narrow gaps and chip away with quick claws.'
}
