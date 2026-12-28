import { biomeId, type Biome } from './biomes.ts'
import type { Fortification, Stronghold, outposts } from './buildings.ts'
import { guardSpec } from './units.ts'

export type Race = 'humans' | 'demons'
export type Tier = 0 | 1 | 2
export type BuildingKind = Stronghold | keyof typeof outposts
type Defender = Readonly<{ name: string, speed: number, ticks: number }>
type RaceSpec = Readonly<{
  contentId: number // Keep this ID when renaming the faction.
  name: string
  homeland: Biome
  buildings: Record<BuildingKind | Fortification, string>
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
    buildings: {
      hut: 'Hut', manor: 'Manor', abbey: 'Abbey', keep: 'Castle',
      house: 'Village house', mill: 'Windmill', watchtower: 'Watchtower', bombard: 'Bombard tower',
      barracks: 'Barracks', hospital: 'Hospital', workshop: 'Workshop', arsenal: 'Arsenal',
      stables: 'Reed stables', aviary: 'Kite loft', menagerie: 'Bell foundry',
      rampart: 'Rampart', gate: 'Gate',
    },
    defenders: [defenderRank('humans', 0), defenderRank('humans', 1), defenderRank('humans', 2)],
  },
  demons: {
    contentId: 14373,
    name: 'Demons', homeland: biomeId.inferno,
    buildings: {
      hut: 'Cinder den', manor: 'Horn hall', abbey: 'Ash shrine', keep: 'Hellgate',
      house: 'Imp nest', mill: 'Field cauldron', watchtower: 'Evil eye', bombard: 'Magma cannon',
      barracks: 'Brood pit', hospital: 'Soul well', workshop: 'Ember forge', arsenal: 'Wrath vault',
      stables: 'Flint den', aviary: 'Hookwing roost', menagerie: 'Maw pen',
      rampart: 'Ash wall', gate: 'Ember gate',
    },
    defenders: [defenderRank('demons', 0), defenderRank('demons', 1), defenderRank('demons', 2)],
  },
} as const satisfies Record<Race, RaceSpec>
