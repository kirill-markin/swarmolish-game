import { districtAt, outside } from '../city-wall.ts'
import { ground } from '../content/ground.ts'
import type { CityWall } from '../fort.ts'
import { random } from '../random.ts'
import { cellAt, tile, type Ground } from '../terrain.ts'
import type { Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import { clearingGrove, diagonalRaidPath, farmTrees, naturalGroveVersion } from './opening-level.ts'
import { openingRoads, type RoadBounds } from './settlement-roads.ts'
import { segmentDepth } from './world-grid.ts'
import type { WorldSurface } from './world-network.ts'

export type GroundLot = Point & { radius: number, building?: true, cityWall?: CityWall }
export type GroveCrop = RoadBounds & { version: number, cells: readonly Ground[], lots?: readonly GroundLot[] }
export const groveSpacing = 4 * tile
export const groveClearance = 86
type WorldTree = Point & {
  inferno: boolean, pine: boolean, variant: number, growth: number
  clearing?: true
  base: Point & { size: number }
}

function groveHash(seed: number, col: number, row: number) {
  return mix(seed ^ Math.imul(col, 8397643) ^ Math.imul(row, 4808153))
}

function forestMaturity(world: WorldSurface, x: number, y: number, version: number) {
  const radius = Math.hypot(x, y)
  if (version < naturalGroveVersion) return radius > 850 ? 1 : 0
  if (radius >= 1200) return 1
  const edge = 850 + 150 * world.relief.smooth(x / 320 + 17, y / 280 - 41)
    + 60 * world.relief.smooth(x / 108, y / 95)
  return Math.max(0, Math.min(1, .5 + (radius - edge) / 280))
}

function recordedCell(crop: GroveCrop, x: number, y: number) {
  const dx = x - crop.origin.x, dy = y - crop.origin.y
  if (dx >= -crop.width / 2 && dx < crop.width / 2 && dy >= -crop.height / 2 && dy < crop.height / 2) {
    return crop.cells[cellAt(crop, dx, dy)]
  }
}

// Patrols can move after generation. Only a dense stand fills adjacent cells in its seeded patch.
function recordedGrowth(crop: GroveCrop, cell: Ground, x: number, y: number, growth: number) {
  const adjacent = (p: number) => p + (p < (Math.floor(p / groveSpacing) + .5) * groveSpacing ? tile : -tile)
  const across = recordedCell(crop, adjacent(x), y)
  const along = recordedCell(crop, x, adjacent(y))
  if (across === cell || along === cell) return Math.max(3, growth)
  return across === undefined && along === undefined ? growth : Math.min(2, growth)
}

// Vary the edge between neighboring buildings. Recorded roots keep their original clearance.
function lotClearance(lots: readonly GroundLot[], x: number, y: number, fringe: number | undefined) {
  let clearing = Infinity, neighbors = 0
  for (const lot of lots) {
    const dx = x - lot.x, dy = y - lot.y
    if (dx * dx + dy * dy > (lot.radius + groveClearance) ** 2) continue
    if (lot.cityWall) {
      if (fringe !== undefined && districtAt(lot.cityWall, dx, dy) !== outside) return 0
      continue
    }
    const gap = Math.hypot(dx, dy) - lot.radius
    if (lot.building && fringe !== undefined && gap < fringe && ++neighbors === 2) return 0
    clearing = Math.min(clearing, gap)
  }
  return clearing
}

export function worldTrees(world: WorldSurface, left: number, top: number, right: number, bottom: number,
  lots: readonly GroundLot[], footpaths: (x: number, y: number) => number, spacing: number, version: number, crop?: GroveCrop) {
  const result: WorldTree[] = []
  // The raid starts beyond the saved grid, so its entire approach must use the same grove.
  const opening = crop && crop.origin.x === 0 && crop.origin.y === 0 && crop.version >= 18 ? crop.version : version
  if (!world.clearing?.town && left < clearingGrove.width && top < clearingGrove.height &&
    right > -clearingGrove.width && bottom > -clearingGrove.height) {
    const legacy = crop && crop.version < 18 && version >= 18 ? crop : undefined
    for (const era of legacy ? [version, legacy.version] : [opening]) {
      for (const tree of farmTrees(world.seed, era)) {
        if (tree.x < left || tree.x >= right || tree.y < top || tree.y >= bottom) continue
        if (world.impacts?.at(tree.x, tree.y, 0)) continue
        if (spacing > groveSpacing && (era < 18 || tree.variant < 28)) continue
        const saved = crop && recordedCell(crop, tree.x, tree.y)
        if (saved !== undefined && saved !== ground.tree) continue
        if (legacy && era !== (saved === undefined ? version : legacy.version)) continue
        result.push({ ...tree, clearing: true, growth: 0, base: { x: tree.x, y: tree.y, size: tile } })
      }
    }
  }
  for (let row = Math.floor(top / spacing); row <= Math.floor(bottom / spacing); row++) {
    for (let col = Math.floor(left / spacing); col <= Math.floor(right / spacing); col++) {
      // Each coarser cell picks one of its four children recursively, so
      // zooming in only adds roots to the set sampled at the previous scale.
      let cellX = col, cellY = row
      for (let span = spacing; span > groveSpacing; span /= 2) {
        const child = groveHash(world.seed, cellX, cellY)
        cellX = cellX * 2 + (child & 1)
        cellY = cellY * 2 + ((child >>> 12) & 1)
      }
      const roll = random(mix(world.seed ^ Math.imul(cellX, 73856093) ^ Math.imul(cellY, 19349663)))
      const x = cellX * groveSpacing + roll(4) * tile + tile / 2
      const y = cellY * groveSpacing + roll(4) * tile + tile / 2
      if (x + 4 < left || x - 4 >= right || y + 4 < top || y - 4 >= bottom) continue
      if (Math.abs(x) < 384 && Math.abs(y) < 264) continue
      const saved = crop && recordedCell(crop, x, y)
      if (saved !== undefined && saved !== ground.tree && saved !== ground.needle) continue
      const era = crop && saved !== undefined ? crop.version : version
      if (saved === undefined && opening === 22 && diagonalRaidPath(x, y)) continue
      if (era >= 18 && (x / clearingGrove.width) ** 2 + (y / clearingGrove.height) ** 2 < 1) continue
      const z = world.relief.elevation(x, y)
      if (saved === undefined && (z < 20 || world.originalRockAt(x, y, 16))) continue
      const rain = world.relief.moisture(x, y, z), warmth = world.relief.temperature(x, y, z)
      const heat = world.relief.inferno(x, y)
      const heatLimit = .27 + roll(62) / 100
      const inferno = saved === undefined ? heat > heatLimit : saved === ground.needle
      const grove = world.relief.vegetation(x, y)
      const patch = world.relief.smooth(x / 179 + 63, y / 151 - 24)
      const cover = (inferno ? .39 + grove * 1.15 : .24 + grove * 1.55 + rain * .52 - Math.max(0, .22 - warmth))
        + .43 * patch
      if (cover < .47 + roll(45) / 100 && saved === undefined) {
        if (!lots.length || groveHash(world.seed, cellX, cellY) % 100 >= 11 ||
          !lots.some(lot => !lot.cityWall && Math.hypot(x - lot.x, y - lot.y) < lot.radius + 157)) continue
      }
      const wet = world.water.wetness(x, y, z)
      if (saved === undefined && (wet > -19 || world.fire(x, y, heat, wet) > -5)) continue
      const road = saved !== undefined && crop?.opening
        ? -segmentDepth(x, y, openingRoads(world.findRoad(x, y), crop.opening)) : -world.roadAt(x, y)
      const path = -footpaths(x, y)
      if (saved === undefined && (road < 30 || path < 21)) continue
      const parcels = saved !== undefined && crop?.lots ? crop.lots : lots
      const fringe = saved === undefined ? 56 + groveHash(world.seed, cellX, cellY) % 31 : undefined
      const clearing = lotClearance(parcels, x, y, fringe)
      if (saved === undefined && clearing <= 22) continue
      const room = Math.min(road, path + 9, -wet * 2, clearing + 8)
      // A mature stand can straddle the recorded village edge.
      const maturity = forestMaturity(world, x, y, crop?.version ?? opening)
      const variation = maturity < 1 ? groveHash(world.seed, cellX, cellY) / 2 ** 32 : 0
      const pine = maturity > variation && world.relief.smooth(x / 940, y / 750 + 33) + .64 - warmth > (roll(100) - 74) / 100
      const variant = roll(30)
      const vigor = (cover - .66) * 7.5 + (inferno ? .53 : 0) + roll(150) / 100 - .5
      const mature = roll(100) < 36 ? 3 : 4
      const limit = world.originalRockAt(x, y, 44) ? 1 : mature
      const canopy = maturity * limit + variation
      let growth = era === 16 ? 0 : Math.max(0, Math.floor(Math.min(canopy, vigor, (room - 30) / 14)))
      if (crop && saved !== undefined && era !== 16) growth = recordedGrowth(crop, saved, x, y, growth)
      const core = growth >= 3
      // Only the dense interior fills its whole patch. Break up rows of
      // crowns while keeping each root inside the area it obstructs.
      const west = cellX * groveSpacing, north = cellY * groveSpacing
      const rootX = core ? x + roll(9) - 4 : x
      const rootY = core ? y + roll(9) - 4 : y
      if (rootX < left || rootX >= right || rootY < top || rootY >= bottom) continue
      if (world.impacts?.at(rootX, rootY, 0)) continue
      const base = core ? { x: west + tile / 2, y: north + tile / 2, size: groveSpacing }
        : { x, y, size: tile }
      result.push({ x: rootX, y: rootY, inferno, pine, variant, growth, base })
    }
  }
  return result
}
