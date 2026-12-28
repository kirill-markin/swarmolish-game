import type { Stronghold, outposts } from './buildings.ts'

export type Race = 'humans' | 'demons'
export type Biome = 'grassland' | 'inferno'
export type Tier = 0 | 1 | 2
export type BuildingKind = Stronghold | keyof typeof outposts
type Defender = Readonly<{ name: string, speed: number, ticks: number }>
type RaceSpec = Readonly<{
  name: string
  homeland: Biome
  buildings: Record<BuildingKind, string>
  defenders: readonly [Defender, Defender, Defender]
}>

export const lands = { grassland: 'Grassland', inferno: 'Inferno' } as const
export const races = {
  humans: {
    name: 'Humans', homeland: 'grassland',
    buildings: {
      hut: 'Hut', manor: 'Manor', abbey: 'Abbey', keep: 'Castle',
      house: 'Village house', mill: 'Windmill', watchtower: 'Watchtower', bombard: 'Bombard tower',
      barracks: 'Barracks', hospital: 'Hospital', workshop: 'Workshop', arsenal: 'Arsenal',
    },
    defenders: [
      { name: 'Squire', speed: .9, ticks: 52 },
      { name: 'Knight', speed: 1, ticks: 45 },
      { name: 'Crown champion', speed: 1.1, ticks: 40 },
    ],
  },
  demons: {
    name: 'Demons', homeland: 'inferno',
    buildings: {
      hut: 'Cinder den', manor: 'Horn hall', abbey: 'Ash shrine', keep: 'Hellgate',
      house: 'Imp nest', mill: 'Blade mill', watchtower: 'Evil eye', bombard: 'Magma cannon',
      barracks: 'Brood pit', hospital: 'Soul well', workshop: 'Ember forge', arsenal: 'Wrath vault',
    },
    defenders: [
      { name: 'Imp', speed: 1.05, ticks: 54 },
      { name: 'Hellguard', speed: 1.15, ticks: 47 },
      { name: 'Pit sovereign', speed: 1.25, ticks: 42 },
    ],
  },
} as const satisfies Record<Race, RaceSpec>
