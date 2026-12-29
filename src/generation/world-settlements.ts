import { ground as terrainId } from '../content/ground.ts'
import { biomeFor } from '../content/biomes.ts'
import { moatGeometry, overlapsWater } from '../fort.ts'
import { defenses } from './level.ts'
import { firstBattle, worldVersion } from './opening-level.ts'
import { assignPatrols, productionPlots } from './settlement-ground.ts'
import { random } from '../random.ts'
import { cellAt, center, tile, walkable, type DistrictMoat, type Ground } from '../terrain.ts'
import { projection, pursuitRadius, siteSpec, type Level, type Point } from '../world.ts'
import { battleRoads } from './battle-roads.ts'
import { groveClearance, groveSpacing, worldTrees, type GroundLot } from './world-trees.ts'
import { gridIndex, roadSamples, segmentDepth, segmentIndex, type Segment } from './world-grid.ts'
import { districtWater } from './world-relief.ts'
import type { Ridge } from './world-scenery.ts'
import { townReach, type GeneratedWorld, type WorldSite, type WorldSurface } from './world-network.ts'

export type WorldBattle = {
  seed: number
  water: ReturnType<typeof districtWater>
  origin: Point
  towns: readonly Point[]
  environment: string
  roads: ReturnType<WorldSurface['nearbyRoads']>
  ridges: readonly Ridge[]
  lots: readonly GroundLot[]
  paths: readonly Segment[]
}

type Bounds = Pick<Level, 'width' | 'height'>
export type BattleGround = Bounds & Pick<Level, 'terrain'>

function districtCells(world: GeneratedWorld, site: WorldSite, bounds: Bounds, lots: readonly GroundLot[], paths: readonly Segment[]) {
  const { width, height } = bounds
  const { lowland } = biomeFor(site.biome).landscape
  const cells: Ground[] = Array.from({ length: width * height / tile ** 2 }, (_, i) => {
    const point = center(bounds, i)
    const x = point.x + site.x, y = point.y + site.y
    if (world.bridgeAt(x, y) > 4) return lowland
    const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
    if (wet > -5) return terrainId.water
    if (world.fire(x, y, world.relief.inferno(x, y), wet) > 0) return terrainId.lava
    return world.rockAt(x, y, 0) ? terrainId.mountain : lowland
  })
  const nearPath = segmentIndex(paths, groveClearance, groveSpacing)
  const footpath = (x: number, y: number) => segmentDepth(x, y, nearPath(x, y))
  // Include clusters whose bases cross the edge of the playable crop.
  const dx = width / 2 + groveSpacing, dy = height / 2 + groveSpacing
  for (const tree of worldTrees(world, site.x - dx, site.y - dy, site.x + dx, site.y + dy, lots, footpath, groveSpacing, worldVersion)) {
    const kind = tree.inferno ? terrainId.needle : terrainId.tree
    const base = tree.base
    for (let j = 0; j < base.size; j += tile) {
      const y = base.y + j - site.y
      if (Math.abs(y) >= height / 2) continue
      for (let k = 0; k < base.size; k += tile) {
        const x = base.x + k - site.x
        if (Math.abs(x) >= width / 2) continue
        const i = cellAt(bounds, x, y)
        if (walkable(cells[i])) cells[i] = kind
      }
    }
  }
  return cells
}

type DistrictLayout = Pick<Level, 'fort' | 'buildings' | 'biome'>
export type RecordedDistrict = DistrictLayout & { id: number }

function districtMoat({ fort, buildings }: DistrictLayout) {
  return fort && moatGeometry(fort, buildings[fort.keep])
}

const fortClearing = 194

export function openCountryGround(world: GeneratedWorld, recorded: RecordedDistrict | undefined) {
  const nearby = segmentIndex(world.sites.map(a => ({ a, b: a, radius: 640 })), 0)
  const cache = new Map<number, ReturnType<typeof moatGeometry>>()
  return (x: number, y: number, radius: number) => {
    if (gridIndex(x, y) < 0) return false
    const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
    if (world.bridgeAt(x, y) < radius && (wet > -radius ||
      world.fire(x, y, world.relief.inferno(x, y), wet) >= -radius || world.rockAt(x, y, radius))) return false
    const lots: GroundLot[] = []
    for (const { a: site } of nearby(x, y)) {
      if (!site.id && recorded?.id !== site.id) continue
      if (!cache.has(site.id)) {
        const level = recorded?.id === site.id ? recorded : defenses(site.seed, site.difficulty, site)
        cache.set(site.id, districtMoat(level))
      }
      const moat = cache.get(site.id)
      if (!moat) continue
      if (overlapsWater(moat, x - site.x, y - site.y, radius)) return false
      lots.push({ x: site.x + moat.center.x, y: site.y + moat.center.y, radius: fortClearing })
    }
    const margin = groveSpacing + radius
    return !worldTrees(world, x - margin, y - margin, x + margin, y + margin,
      lots, () => -Infinity, groveSpacing, worldVersion).some(({ base }) => {
        const left = base.x - tile / 2, top = base.y - tile / 2
        return x + radius > left && x - radius < left + base.size && y + radius > top && y - radius < top + base.size
      })
  }
}

// Extend only the live movement grid. Keep the recorded district intact, including older layouts.
export function approachGround(world: GeneratedWorld, site: WorldSite, arena: BattleGround, recorded?: RecordedDistrict): BattleGround {
  const width = arena.width + 2 * pursuitRadius, height = arena.height + 2 * pursuitRadius
  const bounds = { width, height }
  const moats: DistrictMoat[] = []
  const districts: WorldBattle[] = []
  for (const other of world.sites) {
    const x = other.x - site.x, y = other.y - site.y
    if (Math.abs(x) >= width / 2 + 900 || Math.abs(y) >= height / 2 + 900) continue
    const district = worldDistrict(world, other, false)
    districts.push(district.terrain!.world!)
    if (other.id === site.id) continue
    const layout = recorded?.id === other.id ? recorded : district
    const moat = districtMoat(layout)
    if (!moat) continue
    const { center, geometry } = moat
    const reach = 2 * geometry.outerBank
    if (Math.abs(x + center.x) < width / 2 + reach && Math.abs(y + center.y) < height / 2 + reach) {
      moats.push({ x, y, moat, liquid: biomeFor(layout.biome).landscape.liquid })
    }
  }
  const cells = districtCells(world, site, bounds, districts.flatMap(d => d.lots), districts.flatMap(d => d.paths))
  const original = arena.terrain
  if (original) {
    for (let i = 0; i < original.cells.length; i++) {
      const { x, y } = center(arena, i)
      cells[cellAt(bounds, x, y)] = original.cells[i]
    }
  }
  const roads = roadSamples(site, bounds, world.nearbyRoads(site.x, site.y, width, height))
  const trail = [...(original?.trail ?? []), ...roads.filter(p => Math.abs(p.x) > arena.width / 2 || Math.abs(p.y) > arena.height / 2)]
  return { width, height, terrain: { cells, trail, paths: original?.paths, moats: moats.length ? moats : undefined } }
}

export function worldDistrict(world: GeneratedWorld, site: WorldSite, patrols = true): Level {
  if (!site.id) return firstBattle(world.seed)
  const level = defenses(site.seed, site.difficulty, site)
  const { width, height, buildings, towers, fort, guards } = level
  const bounds = { width, height }
  const worldCenter = { x: site.x, y: site.y }
  const toWorld = (p: Point) => ({ x: p.x + site.x, y: p.y + site.y })
  const roads = world.nearbyRoads(site.x, site.y, width, height)
  const ridges = world.ridges.filter(ridge => Math.abs(ridge.x - site.x) < width / 2 + ridge.radius + 192
    && Math.abs(ridge.y - site.y) < height / 2 + 320 + ridge.rise / projection + ridge.depth)
  const lots = [...buildings, ...towers].map((p, i) => ({ ...toWorld(p), radius: siteSpec(level, i).radius + 18 }))
  for (const guard of guards) lots.push({ ...toWorld(guard), radius: 36 })
  if (fort) lots.push({ ...toWorld(buildings[fort.keep]), radius: fortClearing })
  const mainRoads = roadSamples(site, bounds, roads)
  const junctions = mainRoads.filter(p => Math.hypot(p.x, p.y) < 330)
  const localRoads = battleRoads(level, [], random(site.seed), junctions)
  const paths = [...localRoads.trail, ...localRoads.paths].map(p => {
    const a = toWorld(p)
    return { a, b: a, radius: 6 }
  })
  const cells = districtCells(world, site, bounds, lots, paths)
  const margin = townReach + 256
  const towns = world.sites.filter(s => Math.abs(s.x - site.x) < width / 2 + margin && Math.abs(s.y - site.y) < height / 2 + margin)
  const water = districtWater(world.drainage, site.x, site.y, width, height)
  const shared: WorldBattle = { water, towns, seed: world.seed, origin: worldCenter, environment: site.environment, roads, ridges, lots, paths }
  const terrain = { cells, trail: [...mainRoads, ...localRoads.trail], paths: localRoads.paths, world: shared }
  const settled = { ...level, version: worldVersion, terrain }
  return { ...settled, guards: patrols ? assignPatrols(settled) : level.guards, terrain: { ...terrain, plots: productionPlots(settled) } }
}

export function cacheDistricts(world: GeneratedWorld) {
  const cache = new Map<number, Level>()
  return (site: WorldSite) => {
    let level = cache.get(site.id)
    if (!level) {
      level = worldDistrict(world, site, false)
      if (cache.size >= 24) cache.delete(cache.keys().next().value!)
      cache.set(site.id, level)
    }
    return level
  }
}
