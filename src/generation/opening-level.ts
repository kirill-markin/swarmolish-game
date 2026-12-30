import { buildingCatalogs, type StrongholdSpec } from '../content/buildings.ts'
import type { Race } from '../content/races.ts'
import type { Level, Point } from '../world.ts'
import { settlementUnit } from '../content/creatures.ts'
import { unit } from '../content/units.ts'
import { levelRoll, settle } from './level-recipe.ts'
import { ground } from '../content/ground.ts'
import { cellAt, tile } from '../terrain.ts'
import { roadSamples } from './world-grid.ts'
import { campaignRelief, capitalSite } from './campaign-base.ts'

export const worldVersion = 22
export const openingHealth = 1800

export function openingKeep(race: Race, hut: StrongholdSpec) {
  // Keep clearance is measured inside the playable field, before terrain padding.
  return settle({ x: 0, y: 0, hits: openingHealth }, hut, 1, { width: 480, height: 340 },
    Object.values(buildingCatalogs[race].strongholds).flat())
}

export function validateOpening(race: Race): void {
  for (const hut of buildingCatalogs[race].strongholds.hut) openingKeep(race, hut)
}

// The first half is also available before the world planner starts.
export function westernTrail(seed: number) {
  const roll = levelRoll(seed, 1)
  const bend = 45 + roll(15), ripple = 10 + roll(13)
  const steps = 64
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const sway = bend * Math.sin(5 * Math.PI * t) + ripple * Math.sin(9 * Math.PI * t)
    return { x: i ? -1152 * t : 0, y: Math.floor(48 * t + sway + .5) }
  })
}

export const clearingGrove = { width: 528, height: 456 }

export function raidPath(x: number, y: number) {
  return y < 0 && x - y < 1152 && Math.abs(x + y) < 72 * Math.SQRT2
}

export function farmTrees(seed: number, version: number) {
  const roll = levelRoll((seed ^ 0x5acf32) >>> 0, 1)
  if (version < 18) return Array.from({ length: 14 }, (_, i) => ({
    x: (i % 7 - 3) * 96 + roll(6) * tile - 30,
    y: (i < 7 ? -1 : 1) * (186 + roll(6) * tile),
    variant: roll(30), pine: false, inferno: false,
  }))

  const { smooth } = campaignRelief(seed)
  const trees: (Point & { variant: number, pine: boolean, inferno: boolean })[] = []
  const cols = clearingGrove.width / (2 * tile), rows = clearingGrove.height / (2 * tile)
  for (let row = -rows; row < rows; row++) {
    for (let col = -cols; col < cols; col++) {
      const x = (2 * col + roll(2) + .5) * tile
      const y = (2 * row + roll(2) + .5) * tile
      if (Math.abs(y) < (x < 0 ? 108 : 35)) continue
      if (version >= 22 ? raidPath(x, y) : y < 0 && Math.abs(x + 27 * smooth(9, y / 125)) < 64) continue
      const edge = Math.hypot(x / 352, y / 194) + .24 * smooth(x / 99, y / 73)
      const radius = Math.hypot(x / clearingGrove.width, y / clearingGrove.height)
      if (radius >= 1) continue
      const fringe = Math.max(0, radius - .68)
      if (edge < .93 || roll(100) > 83 + 31 * smooth(x / 68, y / 101) - fringe * 270) continue
      trees.push({ x, y, variant: 6 + roll(24), pine: false, inferno: false })
    }
  }
  return trees
}

export const openingSize = { width: 768, height: 528 }

export function firstBattle(seed: number): Level {
  const { race, biome } = capitalSite(seed)
  const creature = settlementUnit(race, unit.worker)
  const guards = Array.from({ length: 50 }, (_, i) => ({
    x: (i % 10 - 4.5) * 12, y: (Math.floor(i / 10) - 2) * 12, creature,
  }))
  const { width, height } = openingSize
  const cells = new Array(width * height / tile ** 2).fill(ground.grass)
  for (const { x, y } of farmTrees(seed, worldVersion)) {
    if (Math.abs(x) < width / 2 && Math.abs(y) < height / 2) cells[cellAt({ width, height }, x, y)] = ground.tree
  }
  const points = westernTrail(seed).filter(p => p.x >= -576)
  const roads = points.slice(1).map((b, i) => ({ a: points[i], b, radius: 11, bridge: false, surface: 'trail' as const }))
  const origin = points[0]
  const trail = roadSamples(origin, { width, height }, roads)
  return {
    seed, version: worldVersion, number: 1, race, biome, width, height,
    buildings: [], towers: [], guards, reserveTicks: [],
    terrain: { cells, trail, world: {
      seed, towns: [], origin, environment: 'Grasslands',
      water: { lake: new Float32Array(0), rivers: [], origin: 0, stride: 0 }, roads, ridges: [],
      lots: [], paths: [],
    } },
  }
}
