import { impactAt } from './impact-terrain.ts'
import { naturalAsh } from './biome-surface.ts'
import { inspectLevelGround, type GroundHit, type GroundPoint } from '../input/inspect-ground.ts'
import { canopyTile, treeTile } from '../rendering/landscape-layout.ts'
import type { Town } from '../kingdom.ts'
import { maxTownCapacity } from './town.ts'
import { beltBank, settlementMoat } from '../city-moat.ts'
import { ground as terrainId } from '../content/ground.ts'
import { materialFor, materialId, materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { unitCatalogs } from '../content/units.ts'
import { biomeFor } from '../content/biomes.ts'
import { outworks, overlaps, overlapsWater, protectedGround } from '../fort.ts'
import { citySections, cityZones, north, outside, sectionGeometry, south } from '../city-wall.ts'
import type { Ornament } from '../content/ornaments.ts'
import { neighborhood, type PropBlock } from './neighborhood.ts'
import { identity, type WorldLayout } from './campaign-base.ts'
import { campaignDefenses } from './level.ts'
import { settlementEdge, settlementPlan, settlementRoutes } from './settlement-plan.ts'
import { clipSettlementRoads, legacyOpening, openingRoads, savedRoadBounds, type RoadBounds } from './settlement-roads.ts'
import { firstBattle, worldVersion } from './opening-level.ts'
import { assignPatrols, productionPlots } from './settlement-ground.ts'
import { cellAt, center, obstruction, pathWidth, tile, walkable, type DistrictMoat, type Ground, type Street, type Terrain } from '../terrain.ts'
import { fortMaterial, projection, pursuitRadius, siteFootprint, siteMaterial, siteSpec, towerSpec, type Level, type Point } from '../world.ts'
import { groveClearance, groveSpacing, worldTrees, type GroundLot, type GroveCrop } from './world-trees.ts'
import { roadSamples, segmentDepth, segmentIndex, worldStep, type Segment } from './world-grid.ts'
import { worldCells } from './world-cells.ts'
import { approachMargin, builtSite, districtBounds } from './settlement-size.ts'
import { districtWater } from './world-relief.ts'
import type { Ridge } from './world-scenery.ts'
import { townReach, type GeneratedWorld, type WorldSite, type WorldSurface } from './world-network.ts'

export type WorldBattle = {
  // Guard posts, patrols and recruit exits are validated against the original district.
  checkpoint?: Terrain
  seed: number
  rating?: number
  water: ReturnType<typeof districtWater>
  origin: Point
  towns: readonly Pick<WorldSite, 'id' | 'x' | 'y' | 'kind' | 'town' | 'giant' | 'landmark' | 'wards'>[]
  environment: string
  // Trees and shorelines use the original road clearances, just as in districtCells.
  regional?: ReturnType<WorldSurface['nearbyRoads']>
  roads: ReturnType<WorldSurface['nearbyRoads']>
  ridges: readonly Ridge[]
  lots: readonly GroundLot[]
  grove?: GroveCrop
  paths: readonly Segment[]
  networks?: readonly StreetNetwork[]
  props?: readonly PropBlock[]
  ornaments?: readonly Ornament[]
}

export type StreetNetwork = {
  id: number
  origin: Point
  edge: number
  streets: readonly Street[] | undefined
  footpaths: { doors: readonly Segment[] } | { samples: readonly Segment[], bounds: RoadBounds, approaches: readonly Point[] }
}

type Bounds = Pick<Level, 'width' | 'height'>
export type BattleGround = Bounds & Pick<Level, 'terrain'>

function districtCells(world: GeneratedWorld, site: Pick<WorldSite, 'x' | 'y' | 'biome'>, bounds: Bounds, lots: readonly GroundLot[],
  paths: readonly Segment[], sample: ReturnType<typeof worldCells>, grove: GroveCrop | undefined) {
  const { width, height } = bounds
  const { lowland } = biomeFor(site.biome).landscape
  const cells = sample(site.x - width / 2, site.y - height / 2, width, height, lowland)
  const nearPath = segmentIndex(paths, groveClearance, groveSpacing)
  const footpath = (x: number, y: number) => segmentDepth(x, y, nearPath(x, y))
  // Include clusters whose bases cross the edge of the playable crop.
  const dx = width / 2 + groveSpacing, dy = height / 2 + groveSpacing
  for (const tree of worldTrees(world, site.x - dx, site.y - dy, site.x + dx, site.y + dy, lots, footpath, groveSpacing, worldVersion, grove)) {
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

function districtMoat({ fort, buildings, cityWall }: Level) {
  return fort && settlementMoat(fort, buildings[fort.keep], cityWall)
}

function inside({ width, height }: Bounds, p: Point) {
  return Math.abs(p.x) <= width / 2 && Math.abs(p.y) <= height / 2
}

function districtLots(site: WorldSite, level: Level, layout: WorldLayout) {
  const { buildings, towers, guards, fort, cityWall } = level
  const lot = (p: Point, radius: number) => ({ x: p.x + site.x, y: p.y + site.y, radius })
  const lots: GroundLot[] = [...buildings, ...towers].map((p, i) => ({
    ...lot(p, siteFootprint(p, siteSpec(level, i)).radius + 18), building: true,
  }))
  // Only the leading structure footprints block the wizard. Yards exclude groves.
  if (layout >= 9) {
    for (const tower of towers) {
      const { yard } = towerSpec(level.race, tower)
      if (yard) lots.push(lot(tower, yard.radius))
    }
  }
  for (const guard of guards) lots.push(lot(guard, 36))
  if (fort) lots.push(lot(buildings[fort.keep], fort.moat === 'double' ? 258 : 194))
  if (cityWall) {
    // The wall sections protect the edges. Reserve the enclosed yards as well.
    lots.push({ x: site.x, y: site.y, radius: Math.hypot(level.width, level.height) / 2, cityWall })
    for (const section of citySections(cityWall)) {
      const channel = fort?.moat === 'tiered' && section.zones === (north | south)
      lots.push(lot(section, channel ? beltBank : 24))
    }
  }
  return lots
}

function districtSource(world: GeneratedWorld, source: WorldSite, recorded: RecordedDistrict | undefined) {
  const site = builtSite(source)
  if (recorded?.id === site.id) return { level: recorded, streets: recorded.terrain.streets, occupied: [] }
  const plan = settlementPlan(world, site)
  if (recorded && !recorded.terrain.streets) {
    // Pre-street crops can contain obstacles where a neighboring suburb now extends.
    // Keep the entire parcel approach, including the recruit aisle, outside the saved grid.
    const origin = world.sites.find(s => s.id === recorded.id)!
    const dx = site.x - origin.x, dy = site.y - origin.y
    if (Math.abs(dx) < (plan.width + recorded.width) / 2 && Math.abs(dy) < (plan.height + recorded.height) / 2) {
      plan.lots = plan.lots.filter(p => Math.abs(dx + p.x) >= recorded.width / 2 + approachMargin
        || Math.abs(dy + p.y) >= recorded.height / 2 + approachMargin)
    }
  }
  return { ...campaignDefenses(site, plan, world.mode), streets: plan.streets }
}

// Count the initial district before patrols, terrain grids or live reinforcements.
function fixedRating(site: WorldSite) {
  if (site.town) return site.town.level
  if (site.id === 0) return 1
  if (site.id === identity(-1, 0)) return 2
}

export function districtOverview(world: GeneratedWorld, site: WorldSite, recorded?: RecordedDistrict) {
  if (!site.id && !site.town && site.id !== recorded?.id) return { difficulty: 1, materials: [] }
  return districtDetails(site, districtSource(world, site, recorded).level)
}

export function districtDetails(site: WorldSite, level: Level) {
  return { difficulty: districtRating(site, level), materials: districtMaterials(level) }
}

function districtRating(site: WorldSite, level: Level) {
  return fixedRating(site) ?? level.terrain?.world?.rating ?? layoutRating(level)
}

export function districtMaterials(level: Level): MaterialRecipe[] {
  const { race, buildings, towers, fort, cityWall } = level
  const materials = new Set<MaterialRecipe>()
  if (cityWall) {
    for (const ring of [cityWall, cityWall.ward, ...outworks(cityWall)]) {
      if (!ring) continue
      materials.add(materialFor(ring.material).art)
      if (ring.gates.length) materials.add('wood') // City doors are wooden even between stone posts.
    }
  }
  if (fort) {
    materials.add(materialFor(fortMaterial(race, fort, 'rampart')).art)
    materials.add(materialFor(fortMaterial(race, fort, 'gate')).art)
    materials.add(cityWall?.bastion ? 'stone' : 'wood')
  }
  for (let i = 0; i < buildings.length + towers.length && materials.size < materialRecipes.length; i++) {
    materials.add(materialFor(siteMaterial(level, i)).art)
  }
  return materialRecipes.filter(recipe => materials.has(recipe))
}

function layoutRating(level: Level) {
  const { buildings, towers, guards, cityWall, fort } = level
  const frontline = unitCatalogs[level.race].opening.frontline
  const posts = guards.filter(g => g.reserveFor !== undefined || g.creature.id !== frontline)
  const defenses = (cityWall ? 3 + cityWall.posts.length : 0) + (cityWall?.ward ? 3 : 0)
    + outworks(cityWall).reduce((sum, yard) => sum + 3 + yard.posts.length, 0)
    + (cityWall?.bastion ? 3 : 0) + (fort ? 3 : 0) + (fort?.moat === 'double' || fort?.moat === 'tiered' ? 4 : fort?.moat ? 2 : 0)
  const structures = [...buildings, ...towers]
  const garrisons = structures.filter(b => b.garrison).length
  const siege = structures.some(b => b.material === materialId.stone) ? 2 : 0
  return Math.max(3, structures.length + garrisons + posts.length + defenses + siege)
}

function recordedNetwork(seed: number, site: WorldSite, level: RecordedDistrict): StreetNetwork {
  const { streets, trail, paths } = level.terrain
  const samples: Segment[] = []
  for (const point of paths ?? []) {
    if (!inside(level, point)) continue
    const a = { x: point.x + site.x, y: point.y + site.y }
    samples.push({ a, b: a, radius: pathWidth })
  }
  const edge = settlementEdge(level)
  // Beyond the circular cut the saved corners can contain a neighbor's avenues.
  const approaches = trail.filter(p => inside(level, p) && (!streets || Math.hypot(p.x, p.y) >= edge - 1e-6))
    .map(p => ({ x: site.x + p.x, y: site.y + p.y }))
  return { id: site.id, origin: { x: site.x, y: site.y }, edge, streets,
    footpaths: { samples, bounds: savedRoadBounds(seed, site, level), approaches } }
}

// Icon scales only need the road survey, never parcels, occupants or terrain cells.
export function atlasNetworks(world: GeneratedWorld) {
  const routes = new Map<number, StreetNetwork>()
  function get(site: WorldSite) {
    let network = routes.get(site.id)
    if (!network) {
      if (world.recorded?.id === site.id) network = recordedNetwork(world.seed, site, world.recorded)
      else {
        const { streets, edge } = settlementRoutes(world, builtSite(site))
        network = { id: site.id, origin: { x: site.x, y: site.y }, edge, streets, footpaths: { doors: [] } }
      }
      routes.set(site.id, network)
    }
    return network
  }
  return Object.assign(get, { invalidate: (id: number) => routes.delete(id) })
}

function districtLayout(world: GeneratedWorld, site: WorldSite, recorded: RecordedDistrict | undefined) {
  const toWorld = (p: Point) => ({ x: p.x + site.x, y: p.y + site.y })
  const { level, occupied, streets } = districtSource(world, site, recorded)
  const avenues: Segment[] = [], lanes: Segment[] = []
  for (const { a, b, radius, kind } of streets ?? []) {
    const route = kind === 'lane' ? lanes : avenues
    route.push({ a: toWorld(a), b: toWorld(b), radius })
  }
  const doors: Segment[] = []
  // The keep faces the plaza. Connect only occupied parcels, stopping at their setbacks.
  for (const lot of occupied) {
    const dx = lot.frontage.x - lot.x, dy = lot.frontage.y - lot.y
    const t = (lot.radius + pathWidth) / Math.hypot(dx, dy)
    const door = { x: lot.x + dx * t, y: lot.y + dy * t }
    doors.push({ a: toWorld(lot.frontage), b: toWorld(door), radius: pathWidth })
  }
  const network: StreetNetwork = recorded?.id === site.id ? recordedNetwork(world.seed, site, recorded) : {
    id: site.id, origin: { x: site.x, y: site.y }, edge: settlementEdge(level), streets, footpaths: { doors },
  }
  const samples = 'samples' in network.footpaths ? network.footpaths.samples : []
  lanes.push(...doors)
  const paths = [...avenues, ...lanes, ...samples]
  if (!streets && 'samples' in network.footpaths) {
    // Reserve the connection beyond the saved cells in the grove and movement grids.
    const { opening } = network.footpaths.bounds
    if (opening) paths.push(...openingRoads([], opening))
    for (const a of network.footpaths.approaches) paths.push({ a, b: a, radius: pathWidth })
  }
  let grove: GroveCrop | undefined
  if (recorded && recorded.version >= 16 && 'samples' in network.footpaths) {
    // Crown sizes use the original street posts, before patrols moved the guards.
    const lots = site.id && streets && level.version >= 21
      ? districtLots(site, { ...level, guards: districtSource(world, site, undefined).level.guards }, world.relief.layout) : undefined
    grove = { ...network.footpaths.bounds, version: level.version, cells: recorded.terrain.cells, lots }
  }
  return { level, avenues, lanes, paths, lots: districtLots(site, level, world.relief.layout), grove, site, streets, network, moat: districtMoat(level) }
}

type District = ReturnType<typeof districtLayout>

export function districtGrove(districts: readonly District[]) {
  const grove = districts.find(d => d.grove)?.grove
  if (!grove?.lots || districts.length === 1) return grove
  return { ...grove, lots: districts.flatMap(d => d.grove?.lots ?? d.lots) }
}

// A version 16 root inside the saved grid cannot block a dense patch beyond its edge.
function movementGrove(districts: readonly District[]) {
  return districts.find(d => d.grove?.version === 16 || d.site.id === 0)?.grove
}

function groundFeatures(districts: readonly District[]) {
  if (districts.length === 1) return districts[0]
  return { lots: districts.flatMap(d => d.lots), paths: districts.flatMap(d => d.paths) }
}

function districtCache(world: GeneratedWorld, recorded: RecordedDistrict | undefined) {
  const layouts = new Map<number, District>()
  const crops = world.sites.filter(site => site.id || site.town || site.id === recorded?.id).map(site => {
    const { width, height } = site.id === recorded?.id ? recorded : districtBounds(site)
    return { site, width, height }
  })
  const byPoint = segmentIndex(crops.map(crop => ({
    ...crop, a: crop.site, b: crop.site, radius: Math.max(crop.width, crop.height) / 2 + 256,
  })), worldStep)
  function layout(site: WorldSite) {
    let district = layouts.get(site.id)
    if (district) layouts.delete(site.id)
    else {
      district = districtLayout(world, site, recorded)
      if (layouts.size >= 48) layouts.delete(layouts.keys().next().value!)
    }
    layouts.set(site.id, district)
    return district
  }
  // Include the road sample apron and the grove fringe around occupied parcels.
  function nearby(x: number, y: number, halfWidth: number, halfHeight: number) {
    const result: District[] = []
    const candidates = halfWidth <= worldStep && halfHeight <= worldStep ? byPoint(x, y) : crops
    for (const crop of candidates) {
      const { site, width, height } = crop
      if (world.impacts.lost.has(site.id)) continue
      if (Math.abs(site.x - x) > halfWidth + width / 2 + 256 ||
        Math.abs(site.y - y) > halfHeight + height / 2 + 256) continue
      const district = layout(site)
      if (Math.abs(site.x - x) <= halfWidth + district.level.width / 2 + 256 &&
        Math.abs(site.y - y) <= halfHeight + district.level.height / 2 + 256) result.push(district)
    }
    return result
  }
  return { recorded, layout, nearby, sample: worldCells(world) }
}

const caches = new WeakMap<GeneratedWorld, ReturnType<typeof districtCache>>()

export function applyTown(world: GeneratedWorld, site: WorldSite, town: Town | undefined) {
  if (town) {
    if (site.id !== town.id || world.impacts.lost.has(site.id) || !Number.isInteger(town.level)
      || town.level < 1 || town.level > maxTownCapacity(site)) throw new RangeError(`Invalid town at site ${site.id}`)
    if (world.recorded?.id === site.id) world.recorded = undefined
    site.town = town
  } else delete site.town
  caches.delete(world)
}

function districtsFor(world: GeneratedWorld, recorded: RecordedDistrict | undefined) {
  const cache = caches.get(world)
  if (cache && cache.recorded === recorded) return cache
  const next = districtCache(world, recorded)
  caches.set(world, next)
  return next
}

export function settlementLayout(world: GeneratedWorld, site: WorldSite, recorded: RecordedDistrict | undefined) {
  return districtsFor(world, recorded).layout(site).level
}

// A tile may need an outlying grove clearance without needing the settlement's movement grid.
export function atlasDistricts(world: GeneratedWorld, x: number, y: number, halfWidth: number, halfHeight: number) {
  return districtsFor(world, world.recorded).nearby(x, y, halfWidth, halfHeight)
}

export function inspectWorldGround(world: GeneratedWorld, recorded: RecordedDistrict | undefined, point: GroundPoint): GroundHit {
  const { x, y, raised } = point
  if (world.indexAt(x, y) < 0) return
  if (typeof raised === 'object') return raised
  const impact = world.impacts.at(x, y, 0)
  if (impact) return impact.spell === 'moonfall' ? terrainId.water : terrainId.ash
  const districts = districtsFor(world, recorded).nearby(x, y, groveSpacing, groveSpacing)
  const { lots, paths } = groundFeatures(districts)
  const footpath = (u: number, v: number) => segmentDepth(u, v, paths)
  // The atlas stores the base row under each opaque pixel, even off the trunk.
  if (raised && world.rockAt(x, y, tile)) return terrainId.mountain
  const trees = worldTrees(world, x - groveSpacing, y - groveSpacing, x + groveSpacing, y + groveSpacing,
    lots, footpath, groveSpacing, worldVersion, districtGrove(districts))
  for (const tree of trees) {
    const { base } = tree
    const dx = x - base.x + tile / 2, dy = y - base.y + tile / 2
    const radius = (tree.growth ? canopyTile.width : treeTile.width) / 2
    const ground = tree.inferno ? terrainId.needle : terrainId.tree
    if (raised) {
      if (Math.abs(tree.x - x) <= radius && Math.abs(tree.y - y) <= (tree.inferno ? tile : 0)) {
        return { ground, pine: tree.pine, variant: tree.variant }
      }
    } else if (dx >= 0 && dx < base.size && dy >= 0 && dy < base.size) return ground
  }
  let roads = world.findRoad(x, y)
  for (const { site, level, moat, network } of districts) {
    const dx = x - site.x, dy = y - site.y
    if (moat && overlapsWater(moat, dx, dy, 0)) return biomeFor(level.biome).landscape.liquid
    if (recorded?.id === site.id) {
      const saved = inspectLevelGround(recorded, { x: dx, y: dy })
      if (saved !== undefined && saved !== terrainId.grass && saved !== terrainId.ash) return saved
    }
    if (network.streets) roads = clipSettlementRoads(site, network.edge, roads).roads
  }
  if (world.bridgeAt(x, y) >= 0) return 'road'
  const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
  if (wet >= 0) return terrainId.water
  if (world.fire(x, y, world.relief.inferno(x, y), wet) >= 0) return terrainId.lava
  if (world.rockAt(x, y, 0)) return terrainId.mountain
  if (segmentDepth(x, y, roads) >= 0 || footpath(x, y) >= 0) return 'road'
  return naturalAsh(world.seed)(Math.floor(x / 4) * 4 + 2, Math.floor(y / 4) * 4 + 2) ? terrainId.ash : terrainId.grass
}

export function wizardGround(world: GeneratedWorld, recorded: RecordedDistrict | undefined) {
  const { nearby, sample } = districtsFor(world, recorded)
  const side = 2 * groveSpacing
  const bounds = { width: side, height: side }
  const pages = new Map<number, Ground[]>()
  let revision = world.impacts.revision
  const walls = new WeakMap<Level, ReturnType<typeof citySections>>()
  function page(x: number, y: number) {
    const districts = nearby(x, y, side / 2, side / 2)
    const { lots, paths } = groundFeatures(districts)
    const cells = districtCells(world, { x, y, biome: world.sites[0].biome }, bounds, lots, paths, sample, movementGrove(districts))
    for (const { site, level, moat, lots } of districts) {
      const dx = site.x - x, dy = site.y - y
      if (site.id === recorded?.id) overlayCells(world, { x, y }, bounds, cells, recorded, recorded.terrain, dx, dy)
      if (Math.abs(dx) > level.width / 2 + side || Math.abs(dy) > level.height / 2 + side) continue
      const structures = lots.slice(0, level.buildings.length + level.towers.length)
      let sections = walls.get(level)
      if (level.town && level.cityWall && !sections) {
        sections = citySections(level.cityWall).filter(wall => !wall.gate)
        walls.set(level, sections)
      }
      const nearbyWalls = sections?.filter(wall => Math.abs(wall.x + dx) < side + 32 && Math.abs(wall.y + dy) < side + 32)
      for (let i = 0; i < cells.length; i++) {
        const { x: px, y: py } = center(bounds, i)
        const u = px - dx, v = py - dy
        if (protectedGround(level, u, v, tile) || (moat && overlapsWater(moat, u, v, tile))
          || (nearbyWalls ? nearbyWalls.some(wall => overlaps(wall, u, v, tile / 2, sectionGeometry(wall)))
            : level.cityWall && cityZones(level.cityWall, u, v, tile) !== outside)
          || structures.some(p => (p.x - x - px) ** 2 + (p.y - y - py) ** 2 < p.radius ** 2)) cells[i] = terrainId.cliff
      }
    }
    world.impacts.apply({ x, y }, bounds, cells)
    return cells
  }
  return (x: number, y: number) => {
    if (world.indexAt(x, y) < 0) return terrainId.cliff
    if (revision !== world.impacts.revision) {
      pages.clear()
      revision = world.impacts.revision
    }
    const col = Math.floor(x / side), row = Math.floor(y / side)
    const key = row * 65536 + col
    const cx = (col + .5) * side, cy = (row + .5) * side
    let cells = pages.get(key)
    if (!cells) {
      cells = page(cx, cy)
      pages.set(key, cells)
    }
    return cells[cellAt(bounds, x - cx, y - cy)]
  }
}

export function openCountryGround(world: GeneratedWorld, recorded: RecordedDistrict | undefined) {
  const { nearby, sample } = districtsFor(world, recorded)
  return (x: number, y: number, radius: number) => {
    if (world.indexAt(x, y) < 0) return false
    const impact = world.impacts.at(x, y, radius)
    if (impact?.spell === 'moonfall') return false
    if (impact && world.impacts.at(x, y, -radius) === impact) return true
    const districts = nearby(x, y, radius, radius)
    let boundary: WorldSite | undefined
    for (const { site, moat } of districts) {
      if (moat && overlapsWater(moat, x - site.x, y - site.y, radius)) return false
      if (recorded?.id === site.id) {
        const dx = Math.abs(x - site.x) - recorded.width / 2, dy = Math.abs(y - site.y) - recorded.height / 2
        if (dx <= -radius && dy <= -radius && !impact) {
          const obstacle = obstruction(recorded, x - site.x, y - site.y, radius)
          if (!world.impacts.revision || obstacle !== terrainId.mountain && obstacle !== terrainId.tree
            && obstacle !== terrainId.needle) return obstacle === undefined
        }
        if (dx < radius && dy < radius) boundary = site
      }
    }
    const { lots, paths } = groundFeatures(districts)
    const grove = movementGrove(districts)
    if (boundary && recorded) {
      const cx = Math.round(x / tile) * tile, cy = Math.round(y / tile) * tile
      const side = 2 * tile * Math.ceil(radius / tile + .5)
      const bounds = { width: side, height: side }
      const cells = districtCells(world, { ...boundary, x: cx, y: cy }, bounds, lots, paths, sample, grove)
      const origin = { x: cx, y: cy }
      overlayCells(world, origin, bounds, cells, recorded, recorded.terrain, boundary.x - cx, boundary.y - cy)
      world.impacts.apply(origin, bounds, cells)
      const probe = { ...recorded, ...bounds, terrain: { cells, trail: [] } }
      return obstruction(probe, x - cx, y - cy, radius) === undefined
    }
    const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
    if (world.bridgeAt(x, y) < radius && (wet > -radius ||
      world.fire(x, y, world.relief.inferno(x, y), wet) >= -radius || world.rockAt(x, y, radius))) return false
    const margin = groveSpacing + radius
    return !worldTrees(world, x - margin, y - margin, x + margin, y + margin,
      lots, (x, y) => segmentDepth(x, y, paths), groveSpacing, worldVersion, grove).some(({ base }) => {
        const left = base.x - tile / 2, top = base.y - tile / 2
        return x + radius > left && x - radius < left + base.size && y + radius > top && y - radius < top + base.size
      })
  }
}

function overlayCells(world: GeneratedWorld, origin: Point, bounds: Bounds, cells: Ground[], arena: Bounds, original: Terrain,
  dx: number, dy: number) {
  const left = Math.max(-bounds.width / 2, dx - arena.width / 2)
  const right = Math.min(bounds.width / 2, dx + arena.width / 2)
  const top = Math.max(-bounds.height / 2, dy - arena.height / 2)
  const bottom = Math.min(bounds.height / 2, dy + arena.height / 2)
  for (let y = top + tile / 2; y < bottom; y += tile) {
    for (let x = left + tile / 2; x < right; x += tile) {
      const cell = original.cells[cellAt(arena, x - dx, y - dy)]
      const index = cellAt(bounds, x, y)
      if (world.impacts.revision && cell !== cells[index]) {
        // A strike can remove a whole ridge or grove from beyond the recorded grid.
        if (cell === terrainId.mountain && world.rockAt !== world.originalRockAt
          && !world.rockAt(origin.x + x, origin.y + y, 0)) continue
        if ((cell === terrainId.tree || cell === terrainId.needle)
          && world.impacts.at(origin.x + x, origin.y + y, groveSpacing * Math.SQRT2)) continue
      }
      cells[index] = cell
    }
  }
}

function districtGeometry(world: GeneratedWorld, site: WorldSite, bounds: Bounds, recorded: RecordedDistrict | undefined) {
  const { width, height } = bounds
  const moats: DistrictMoat[] = []
  const { nearby, sample } = districtsFor(world, recorded)
  const districts = nearby(site.x, site.y, width / 2, height / 2)
  const regional = world.nearbyRoads(site.x, site.y, width, height)
  const opening = recorded && regional.some(p => p.surface === 'trail')
    ? legacyOpening(world.seed, recorded.id, recorded) : undefined
  let roads = opening ? openingRoads(regional, opening) : regional
  let saved: { site: WorldSite, level: RecordedDistrict } | undefined
  for (const district of districts) {
    const { site: other, level, moat } = district
    const x = other.x - site.x, y = other.y - site.y
    if (district.streets) roads = clipSettlementRoads(other, settlementEdge(level), roads).roads
    if (other.id === site.id) continue
    if (other.id === recorded?.id) saved = { site: other, level: recorded }
    if (!moat) continue
    const { center, geometry } = moat
    const reach = moat.belt?.reach ?? 2 * geometry.outerBank
    if (Math.abs(x + center.x) < width / 2 + reach && Math.abs(y + center.y) < height / 2 + reach) {
      moats.push({ x, y, moat, liquid: biomeFor(level.biome).landscape.liquid })
    }
  }
  const { lots, paths } = groundFeatures(districts)
  return { regional, roads, lots, paths, districts, saved, sample, moats: moats.length ? moats : undefined }
}

function movementTerrain(world: GeneratedWorld, site: WorldSite, bounds: Bounds,
  geometry: ReturnType<typeof districtGeometry>, arena?: BattleGround) {
  const { roads, lots, paths, districts, saved, moats } = geometry
  const cells = districtCells(world, site, bounds, lots, paths, geometry.sample, movementGrove(districts))
  const generated = districts.filter(d => !d.level.terrain)
  const avenues = generated.flatMap(d => d.avenues)
  const lanes = generated.flatMap(d => d.lanes)
  let trail = roadSamples(site, bounds, [...roads, ...avenues])
  let local = roadSamples(site, bounds, lanes).filter(p => inside(bounds, p))

  // Road aprons can reach another settlement. Only the interior belongs to the source arena.
  function overlay(source: BattleGround, dx: number, dy: number) {
    if (!source.terrain) return
    overlayCells(world, site, bounds, cells, source, source.terrain, dx, dy)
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

function impactedTerrain(world: GeneratedWorld, site: WorldSite, bounds: Bounds, terrain: Terrain): Terrain {
  if (!world.impacts.revision) return terrain
  const dx = bounds.width / 2, dy = bounds.height / 2
  if (!world.impacts.crop(site.x - dx, site.y - dy, site.x + dx, site.y + dy).length) return terrain
  const cells = terrain.cells.slice()
  const scars = world.impacts.apply(site, bounds, cells)
  const intact = (p: Point) => !impactAt(scars, site.x + p.x, site.y + p.y, 0)
  return { ...terrain, cells, trail: terrain.trail.filter(intact), paths: terrain.paths?.filter(intact) }
}

// Extend only the live movement grid. Keep the recorded district intact, including older layouts.
export function approachGround(world: GeneratedWorld, site: WorldSite, arena: BattleGround, recorded?: RecordedDistrict): BattleGround {
  const bounds = { width: arena.width + 2 * pursuitRadius, height: arena.height + 2 * pursuitRadius }
  const geometry = districtGeometry(world, site, bounds, recorded)
  return { ...bounds, terrain: impactedTerrain(world, site, bounds, movementTerrain(world, site, bounds, geometry, arena)) }
}

export function worldDistrict(world: GeneratedWorld, site: WorldSite, patrols = true, recorded?: RecordedDistrict): Level {
  if (!site.id && !site.town && site.id !== recorded?.id) return firstBattle(world.seed, world.relief.layout, world.mode)
  const home = districtsFor(world, recorded).layout(site)
  const { level, streets } = home
  const { width, height } = level
  const worldCenter = { x: site.x, y: site.y }
  const ridges = world.ridges.filter(ridge => Math.abs(ridge.x - site.x) < width / 2 + ridge.radius + 192
    && Math.abs(ridge.y - site.y) < height / 2 + 320 + ridge.rise / projection + ridge.depth)
  const geometry = districtGeometry(world, site, level, recorded)
  const { roads, lots, paths } = geometry
  const margin = townReach(world.relief.layout) + 256
  const towns = world.sites.filter(s => Math.abs(s.x - site.x) < width / 2 + margin && Math.abs(s.y - site.y) < height / 2 + margin)
  const water = districtWater(world.drainage, site.x, site.y, width, height, world.relief.grid)
  const shared: WorldBattle = {
    water, towns, seed: world.seed, rating: districtRating(site, level), origin: worldCenter, environment: site.environment, roads, ridges, lots, paths,
    regional: geometry.regional, networks: geometry.districts.map(d => d.network),
    grove: districtGrove(geometry.districts),
  }
  const terrain = level.terrain ?? { ...movementTerrain(world, site, level, geometry), streets }
  const settled = { ...level, terrain: { ...terrain, world: shared } }
  const guards = !level.terrain && patrols ? assignPatrols(settled, !!site.regiments) : level.guards
  const plots = level.terrain ? level.terrain.plots : productionPlots(world.relief.layout >= 9 ? { ...settled, guards } : settled)
  const details = streets && neighborhood({ ...settled, guards }, streets, plots ?? [])
  const original = { ...terrain, plots }
  const current = impactedTerrain(world, site, level, original)
  if (current !== original) {
    shared.checkpoint = original
    if (details) {
      const intact = (p: Point) => !world.impacts.at(site.x + p.x, site.y + p.y, 0)
      details.props = details.props.map(block => ({ ...block, props: block.props.filter(intact) }))
      details.ornaments = details.ornaments.filter(intact)
    }
  }
  return { ...level, guards, terrain: { ...current, world: { ...shared, ...details } } }
}

export function cacheDistricts(world: GeneratedWorld) {
  const cache = new Map<number, Level>()
  return (site: WorldSite) => {
    let level = cache.get(site.id)
    if (level) cache.delete(site.id)
    else {
      // Props must clear the same final guard posts as the live battle and its checkpoint.
      level = worldDistrict(world, site, true, world.recorded)
      if (cache.size >= 24) cache.delete(cache.keys().next().value!)
    }
    cache.set(site.id, level)
    return level
  }
}
