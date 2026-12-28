import type { Fortification, Stronghold, outposts } from './buildings.ts'
import { greatswords, unitFor } from './units.ts'

export type Race = 'humans' | 'demons'
export type Biome = 'grassland' | 'inferno'
export type Tier = 0 | 1 | 2
export type BuildingKind = Stronghold | keyof typeof outposts
type Defender = Readonly<{ name: string, speed: number, ticks: number }>
type RaceSpec = Readonly<{
  name: string
  homeland: Biome
  buildings: Record<BuildingKind | Fortification, string>
  defenders: readonly [Defender, Defender, Defender]
}>

function defenderRank(race: Race, tier: Tier): Defender {
  const { name, body: { speed }, powers: [{ ticks }] } = unitFor(race, greatswords[tier])
  return { name, speed, ticks }
}

export const lands = { grassland: 'Grassland', inferno: 'Inferno' } as const
export const races = {
  humans: {
    name: 'Humans', homeland: 'grassland',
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
    name: 'Demons', homeland: 'inferno',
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

export function workerJob(race: Race): string {
  return race === 'humans'
    ? 'Draw on opposite sides of a target. A Peasant doubles its damage when an ally is in reach on the far side.'
    : 'Slip into narrow gaps and chip away with quick claws.'
}
