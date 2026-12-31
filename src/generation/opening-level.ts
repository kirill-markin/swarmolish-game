import { buildingCatalogs, type StrongholdSpec } from '../content/buildings.ts'
import type { Race } from '../content/races.ts'
import type { Level, Point } from '../world.ts'
import { settlementUnit } from '../content/creatures.ts'
import { unit } from '../content/units.ts'
import { defaultMode, gameModes, type GameMode } from '../game-mode.ts'
import { levelRoll, settle } from './level-recipe.ts'
import { compactWizardStart, oldWizardStart, wizardGroveVersion, wizardStart } from '../wizard.ts'
import { ground } from '../content/ground.ts'
import { cellAt, distanceToSegmentSquared, tile } from '../terrain.ts'
import { westernTrail } from './western-trail.ts'
import { roadSamples } from './world-grid.ts'
import { campaignRelief, capitalSite, type WorldLayout } from './campaign-base.ts'

export const naturalGroveVersion = 30
export const worldVersion = naturalGroveVersion
export const openingHealth = 1800

export function openingKeep(race: Race, hut: StrongholdSpec) {
  // Keep clearance is measured inside the playable field, before terrain padding.
  return settle({ x: 0, y: 0, hits: openingHealth }, hut, 1, { width: 480, height: 340 },
    Object.values(buildingCatalogs[race].strongholds).flat())
}

export function validateOpening(race: Race): void {
  for (const hut of buildingCatalogs[race].strongholds.hut) openingKeep(race, hut)
}

export const clearingGrove = { width: 528, height: 456 }

export function diagonalRaidPath(x: number, y: number) {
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
      if (version === 22 && diagonalRaidPath(x, y)) continue
      if (version < 22 && y < 0 && Math.abs(x + 27 * smooth(9, y / 125)) < 64) continue
      const edge = Math.hypot(x / 352, y / 194) + .24 * smooth(x / 99, y / 73)
      const radius = Math.hypot(x / clearingGrove.width, y / clearingGrove.height)
      if (radius >= 1) continue
      const fringe = Math.max(0, radius - .68)
      if (edge < .93 || roll(100) > 83 + 31 * smooth(x / 68, y / 101) - fringe * 270) continue
      trees.push({ x, y, variant: 6 + roll(24), pine: false, inferno: false })
    }
  }
  // Filter after all rolls so neighboring trees keep their positions and variants.
  if (version < 25) return trees
  if (version < wizardGroveVersion) {
    return trees.filter(({ x, y }) => ((x - oldWizardStart.x) / 72) ** 2 + ((y - oldWizardStart.y) / 114) ** 2 >= 1)
  }

  const pockets = [wizardStart, compactWizardStart]
  const left = wizardStart.x - 6 * tile, right = compactWizardStart.x + 6 * tile
  const grove = trees.filter(({ x, y }) => {
    if (x >= left && x <= right && y >= -150 && y <= -114) return false
    if (version >= naturalGroveVersion && x > wizardStart.x && x < compactWizardStart.x) {
      const radius = 80 + 16 * smooth(x / 48, y / 72)
      if (distanceToSegmentSquared({ x, y }, wizardStart, compactWizardStart) < radius ** 2) return false
    }
    return pockets.every(p => ((x - p.x) / 54) ** 2 + ((y - p.y) / 96) ** 2 >= 1)
  })
  // Keep the glade screened even where the seeded forest edge is sparse.
  for (let x = left; x < right; x += 2 * tile) {
    const offset = roll(2) * tile
    grove.push({ x: x + offset, y: -150 + roll(2) * tile, variant: 12 + roll(18), pine: false, inferno: false })
    grove.push({ x: x + tile - offset, y: -126 + roll(2) * tile, variant: 6 + roll(24), pine: false, inferno: false })
  }
  return grove
}

export const openingSize = { width: 768, height: 528 }

export function firstBattle(seed: number, layout: WorldLayout, mode?: GameMode): Level {
  const { race, biome } = capitalSite(seed)
  const creature = settlementUnit(race, unit.worker)
  const guards = Array.from({ length: gameModes[mode ?? defaultMode].raid ? 50 : 0 }, (_, i) => ({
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
      water: { layout, lake: new Float32Array(0), rivers: [], origin: 0, stride: 0 }, roads, ridges: [],
      lots: [], paths: [],
    } },
  }
}
