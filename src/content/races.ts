import { biomeId, type Biome } from './biomes.ts'

export type Race = 'humans' | 'demons'
export type Tier = 0 | 1 | 2
type RaceSpec = Readonly<{
  contentId: number // Keep this ID when renaming the faction.
  name: string
  homeland: Biome
}>

export const races = {
  humans: {
    contentId: 52749,
    name: 'Humans', homeland: biomeId.grassland,
  },
  demons: {
    contentId: 14373,
    name: 'Demons', homeland: biomeId.inferno,
  },
} as const satisfies Record<Race, RaceSpec>

export function workerJob(race: Race): string {
  return race === 'humans'
    ? 'Surround wooden buildings with an unlimited swarm of axes. Soldiers cut Peasants down quickly and stone stops their attacks.'
    : 'Flood gaps with an unlimited swarm of claws. Surround exposed troops and wood. Area attacks can wipe out a pack and stone stops their claws.'
}
