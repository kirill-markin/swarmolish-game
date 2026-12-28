import { buildingCatalogs, type StrongholdSpec } from '../content/buildings.ts'
import type { Race } from '../content/races.ts'
import type { Level } from '../world.ts'
import { choose, levelRoll, levelVersion, settle, type LevelSetting } from './level-recipe.ts'
import { landscape } from './terrain.ts'

export const openingHealth = 1800

function openingKeep(race: Race, hut: StrongholdSpec) {
  // Keep clearance is measured inside the playable field, before terrain padding.
  return settle({ x: 0, y: 0, hits: openingHealth }, hut, 1, { width: 480, height: 340 },
    Object.values(buildingCatalogs[race].strongholds).flat())
}

export function validateOpening(race: Race): void {
  for (const hut of buildingCatalogs[race].strongholds.hut) openingKeep(race, hut)
}

export function openingLevel(seed: number, { race, biome, bearings }: LevelSetting): Level {
  const roll = levelRoll(seed, 1)
  roll(1) // The starting keep slot still advances the stream.
  const { strongholds } = buildingCatalogs[race]
  const hut = choose(strongholds.hut, roll)
  const building = openingKeep(race, hut)
  // The published gate side, dry flank and support row draws precede terrain even without defenses.
  roll(2)
  roll(2)
  roll(1)
  const level: Level = {
    seed, version: levelVersion, number: 1, race, biome, width: 768, height: 528,
    buildings: [building], towers: [], guards: [], reserveTicks: [],
  }
  return { ...level, terrain: { ...landscape(level, roll, bearings), plots: [] } }
}
