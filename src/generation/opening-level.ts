import { buildingCatalogs, type StrongholdSpec } from '../content/buildings.ts'
import type { Race } from '../content/races.ts'
import type { Level } from '../world.ts'
import { settlementUnit } from '../content/creatures.ts'
import { unit } from '../content/units.ts'
import { levelRoll, settle } from './level-recipe.ts'
import { ground } from '../content/ground.ts'
import { cellAt, tile } from '../terrain.ts'
import { capitalSite } from './campaign-base.ts'

export const worldVersion = 17
export const openingHealth = 1800

export function openingKeep(race: Race, hut: StrongholdSpec) {
  // Keep clearance is measured inside the playable field, before terrain padding.
  return settle({ x: 0, y: 0, hits: openingHealth }, hut, 1, { width: 480, height: 340 },
    Object.values(buildingCatalogs[race].strongholds).flat())
}

export function validateOpening(race: Race): void {
  for (const hut of buildingCatalogs[race].strongholds.hut) openingKeep(race, hut)
}

// The planner connects the far end of this road to the rest of the world.
export const firstRoad = { a: { x: 0, y: 48 }, b: { x: -576, y: 48 }, radius: 11, bridge: false }

export function farmTrees(seed: number) {
  const roll = levelRoll((seed ^ 0x5acf32) >>> 0, 1)
  return Array.from({ length: 14 }, (_, i) => ({
    x: (i % 7 - 3) * 96 + roll(6) * tile - 30,
    y: (i < 7 ? -1 : 1) * (186 + roll(6) * tile),
    variant: roll(30), pine: false, inferno: false,
  }))
}

export function firstBattle(seed: number): Level {
  const { race, biome } = capitalSite(seed)
  const creature = settlementUnit(race, unit.worker)
  const guards = Array.from({ length: 30 }, (_, i) => ({
    x: (i % 10 - 4.5) * 12, y: (Math.floor(i / 10) - 1) * 12, creature,
  }))
  const width = 768, height = 528
  const cells = new Array(width * height / tile ** 2).fill(ground.grass)
  for (const { x, y } of farmTrees(seed)) cells[cellAt({ width, height }, x, y)] = ground.tree
  const trail = Array.from({ length: 145 }, (_, i) => ({ x: -4 * i, y: firstRoad.a.y }))
  return {
    seed, version: worldVersion, number: 1, race, biome, width, height,
    buildings: [], towers: [], guards, reserveTicks: [],
    terrain: { cells, trail, world: {
      seed, towns: [], origin: { x: 0, y: 0 }, environment: 'Grasslands',
      water: { lake: new Float32Array(0), rivers: [], origin: 0, stride: 0 }, roads: [{ ...firstRoad, a: { x: 0, y: 0 }, b: firstRoad.a }, firstRoad], ridges: [],
      lots: [], paths: [],
    } },
  }
}
