import { ground as terrainId } from '../content/ground.ts'
import { biomeFor } from '../content/biomes.ts'
import { moatGeometry, overlapsWater } from '../fort.ts'
import { citySections } from '../city-wall.ts'
import { campaignDefenses } from './level.ts'
import { settlementEdge, settlementPlan } from './settlement-plan.ts'
import { clipSettlementRoads } from './settlement-roads.ts'
import { firstBattle, worldVersion } from './opening-level.ts'
import { assignPatrols, productionPlots } from './settlement-ground.ts'
import { cellAt, center, obstruction, pathWidth, tile, walkable, type DistrictMoat, type Ground, type Terrain } from '../terrain.ts'
import { projection, pursuitRadius, siteFootprint, siteSpec, type Level, type Point } from '../world.ts'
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

export type RecordedDistrict = Level & { id: number, terrain: Terrain }

function districtMoat({ fort, buildings }: Level) {
  return fort && moatGeometry(fort, buildings[fort.keep])
}

function inside({ width, height }: Bounds, p: Point) {
  return Math.abs(p.x) <= width / 2 && Math.abs(p.y) <= height / 2
}

function districtLots(site: WorldSite, level: Level) {
  const { buildings, towers, guards, fort, cityWall } = level
  const lot = (p: Point, radius: number) => ({ x: p.x + site.x, y: p.y + site.y, radius })
  const lots = [...buildings, ...towers].map((p, i) => lot(p, siteFootprint(p, siteSpec(level, i)).radius + 18))
  for (const guard of guards) lots.push(lot(guard, 36))
  if (fort) lots.push(lot(buildings[fort.keep], 194))
  if (cityWall) {
    for (const section of citySections(cityWall)) lots.push(lot(section, 24))
  }
  return lots
}

function districtSource(world: GeneratedWorld, site: WorldSite, recorded: RecordedDistrict | undefined) {
  if (recorded?.id === site.id) return { level: recorded, streets: recorded.terrain.streets, occupied: [] }
  const plan = settlementPlan(world, site)
  return { ...campaignDefenses(site, plan), streets: plan.streets }
}

function districtLayout(world: GeneratedWorld, site: WorldSite, recorded: RecordedDistrict | undefined) {
  const toWorld = (p: Point) => ({ x: p.x + site.x, y: p.y + site.y })
  const { level, occupied, streets } = districtSource(world, site, recorded)
  const avenues: Segment[] = [], lanes: Segment[] = []
  for (const { a, b, radius, kind } of streets ?? []) {
    const route = kind === 'lane' ? lanes : avenues
    route.push({ a: toWorld(a), b: toWorld(b), radius })
  }
  // The keep faces the plaza. Connect only occupied parcels, stopping at their setbacks.
  for (const lot of occupied) {
    const dx = lot.frontage.x - lot.x, dy = lot.frontage.y - lot.y
    const t = (lot.radius + pathWidth) / Math.hypot(dx, dy)
    const door = { x: lot.x + dx * t, y: lot.y + dy * t }
    lanes.push({ a: toWorld(lot.frontage), b: toWorld(door), radius: pathWidth })
  }
  // Older checkpoints have only samples. Door paths also have no street segment.
  const paths = [...avenues, ...lanes]
  if (level.terrain) {
    const { trail, paths: local } = level.terrain
    for (const point of [...(streets ? [] : trail), ...(local ?? [])]) {
      if (!inside(level, point)) continue
      const a = toWorld(point)
      paths.push({ a, b: a, radius: pathWidth })
    }
  }
  return { level, avenues, lanes, paths, lots: districtLots(site, level), site, streets }
}

type District = ReturnType<typeof districtLayout>

function districtReach(site: WorldSite, recorded: RecordedDistrict | undefined) {
  return site.id === recorded?.id ? Math.max(recorded.width, recorded.height) / 2 + 256 : 900
}

export function openCountryGround(world: GeneratedWorld, recorded: RecordedDistrict | undefined) {
  const nearby = segmentIndex(world.sites.map(a => ({ a, b: a, radius: districtReach(a, recorded) })), 0)
  const cache = new Map<number, District>()
  function nearbyDistrict(site: WorldSite) {
    const cached = cache.get(site.id)
    if (cached) return cached
    const district = districtLayout(world, site, recorded)
    if (cache.size >= 24) cache.delete(cache.keys().next().value!)
    cache.set(site.id, district)
    return district
  }
  return (x: number, y: number, radius: number) => {
    if (gridIndex(x, y) < 0) return false
    const districts: District[] = []
    let boundary: WorldSite | undefined
    for (const { a: site } of nearby(x, y)) {
      if (!site.id && site.id !== recorded?.id) continue
      const district = nearbyDistrict(site)
      const moat = districtMoat(district.level)
      if (moat && overlapsWater(moat, x - site.x, y - site.y, radius)) return false
      if (recorded?.id === site.id) {
        const dx = Math.abs(x - site.x) - recorded.width / 2, dy = Math.abs(y - site.y) - recorded.height / 2
        if (dx <= -radius && dy <= -radius) return obstruction(recorded, x - site.x, y - site.y, radius) === undefined
        if (dx < radius && dy < radius) boundary = site
      }
      districts.push(district)
    }
    const lots = districts.flatMap(d => d.lots)
    const paths = districts.flatMap(d => d.paths)
    if (boundary && recorded) {
      // A footprint straddling the old edge must check cells from both grids.
      const cx = Math.round(x / tile) * tile, cy = Math.round(y / tile) * tile
      const side = 2 * tile * Math.ceil(radius / tile + .5)
      const bounds = { width: side, height: side }
      const cells = districtCells(world, { ...boundary, x: cx, y: cy }, bounds, lots, paths)
      overlayCells(bounds, cells, recorded, recorded.terrain, boundary.x - cx, boundary.y - cy)
      const probe = { ...recorded, ...bounds, terrain: { cells, trail: [] } }
      return obstruction(probe, x - cx, y - cy, radius) === undefined
    }
    const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
    if (world.bridgeAt(x, y) < radius && (wet > -radius ||
      world.fire(x, y, world.relief.inferno(x, y), wet) >= -radius || world.rockAt(x, y, radius))) return false
    const margin = groveSpacing + radius
    return !worldTrees(world, x - margin, y - margin, x + margin, y + margin,
      lots, (x, y) => segmentDepth(x, y, paths), groveSpacing, worldVersion).some(({ base }) => {
        const left = base.x - tile / 2, top = base.y - tile / 2
        return x + radius > left && x - radius < left + base.size && y + radius > top && y - radius < top + base.size
      })
  }
}

function overlayCells(bounds: Bounds, cells: Ground[], arena: Bounds, original: Terrain, dx: number, dy: number) {
  const left = Math.max(-bounds.width / 2, dx - arena.width / 2)
  const right = Math.min(bounds.width / 2, dx + arena.width / 2)
  const top = Math.max(-bounds.height / 2, dy - arena.height / 2)
  const bottom = Math.min(bounds.height / 2, dy + arena.height / 2)
  for (let y = top + tile / 2; y < bottom; y += tile) {
    for (let x = left + tile / 2; x < right; x += tile) {
      cells[cellAt(bounds, x, y)] = original.cells[cellAt(arena, x - dx, y - dy)]
    }
  }
}

function districtGeometry(world: GeneratedWorld, site: WorldSite, bounds: Bounds, recorded: RecordedDistrict | undefined,
  home?: District) {
  const { width, height } = bounds
  const moats: DistrictMoat[] = []
  const districts: District[] = []
  let roads = world.nearbyRoads(site.x, site.y, width, height)
  let saved: { site: WorldSite, level: RecordedDistrict } | undefined
  for (const other of world.sites) {
    if (!other.id && other.id !== recorded?.id) continue
    const x = other.x - site.x, y = other.y - site.y
    const margin = districtReach(other, recorded)
    if (Math.abs(x) >= width / 2 + margin || Math.abs(y) >= height / 2 + margin) continue
    const district = home && other.id === site.id ? home : districtLayout(world, other, recorded)
    districts.push(district)
    const { level } = district
    if (district.streets) roads = clipSettlementRoads(other, settlementEdge(level), roads).roads
    if (other.id === site.id) continue
    if (other.id === recorded?.id) saved = { site: other, level: recorded }
    const moat = districtMoat(level)
    if (!moat) continue
    const { center, geometry } = moat
    const reach = 2 * geometry.outerBank
    if (Math.abs(x + center.x) < width / 2 + reach && Math.abs(y + center.y) < height / 2 + reach) {
      moats.push({ x, y, moat, liquid: biomeFor(level.biome).landscape.liquid })
    }
  }
  const lots = districts.flatMap(d => d.lots)
  const paths = districts.flatMap(d => d.paths)
  return { roads, lots, paths, districts, saved, moats: moats.length ? moats : undefined }
}

function movementTerrain(world: GeneratedWorld, site: WorldSite, bounds: Bounds,
  geometry: ReturnType<typeof districtGeometry>, arena?: BattleGround) {
  const { roads, lots, paths, districts, saved, moats } = geometry
  const cells = districtCells(world, site, bounds, lots, paths)
  const generated = districts.filter(d => !d.level.terrain)
  const avenues = generated.flatMap(d => d.avenues)
  const lanes = generated.flatMap(d => d.lanes)
  let trail = roadSamples(site, bounds, [...roads, ...avenues])
  let local = roadSamples(site, bounds, lanes).filter(p => inside(bounds, p))

  // Road aprons can reach another settlement. Only the interior belongs to the source arena.
  function overlay(source: BattleGround, dx: number, dy: number) {
    if (!source.terrain) return
    overlayCells(bounds, cells, source, source.terrain, dx, dy)
    function samples(network: Point[], original: readonly Point[]) {
      const result = network.filter(p => Math.abs(p.x - dx) > source.width / 2 || Math.abs(p.y - dy) > source.height / 2)
      for (const p of original) {
        if (!inside(source, p)) continue
        const point = { x: p.x + dx, y: p.y + dy }
        if (inside(bounds, point)) result.push(point)
      }
      return result
    }
    trail = samples(trail, source.terrain.trail)
    local = samples(local, source.terrain.paths ?? [])
  }
  if (arena) overlay(arena, 0, 0)
  if (saved) overlay(saved.level, saved.site.x - site.x, saved.site.y - site.y)
  return { cells, trail, paths: local, moats }
}

// Extend only the live movement grid. Keep the recorded district intact, including older layouts.
export function approachGround(world: GeneratedWorld, site: WorldSite, arena: BattleGround, recorded?: RecordedDistrict): BattleGround {
  const bounds = { width: arena.width + 2 * pursuitRadius, height: arena.height + 2 * pursuitRadius }
  const geometry = districtGeometry(world, site, bounds, recorded)
  return { ...bounds, terrain: movementTerrain(world, site, bounds, geometry, arena) }
}

export function worldDistrict(world: GeneratedWorld, site: WorldSite, patrols = true, recorded?: RecordedDistrict): Level {
  if (!site.id && site.id !== recorded?.id) return firstBattle(world.seed)
  const home = districtLayout(world, site, recorded)
  const { level, streets } = home
  const { width, height } = level
  const worldCenter = { x: site.x, y: site.y }
  const ridges = world.ridges.filter(ridge => Math.abs(ridge.x - site.x) < width / 2 + ridge.radius + 192
    && Math.abs(ridge.y - site.y) < height / 2 + 320 + ridge.rise / projection + ridge.depth)
  const geometry = districtGeometry(world, site, level, recorded, home)
  const { roads, lots, paths } = geometry
  const margin = townReach + 256
  const towns = world.sites.filter(s => Math.abs(s.x - site.x) < width / 2 + margin && Math.abs(s.y - site.y) < height / 2 + margin)
  const water = districtWater(world.drainage, site.x, site.y, width, height)
  const shared: WorldBattle = { water, towns, seed: world.seed, origin: worldCenter, environment: site.environment, roads, ridges, lots, paths }
  if (level.terrain) return { ...level, terrain: { ...level.terrain, world: shared } }
  const terrain = { ...movementTerrain(world, site, level, geometry), streets, world: shared }
  const settled = { ...level, terrain }
  return { ...settled, guards: patrols ? assignPatrols(settled) : level.guards, terrain: { ...terrain, plots: productionPlots(settled) } }
}

export function cacheDistricts(world: GeneratedWorld) {
  const cache = new Map<number, Level>()
  return (site: WorldSite) => {
    let level = cache.get(site.id)
    if (!level) {
      level = worldDistrict(world, site, false, world.recorded)
      if (cache.size >= 24) cache.delete(cache.keys().next().value!)
      cache.set(site.id, level)
    }
    return level
  }
}
