import { ground as terrainId } from '../content/ground.ts'
import { biomeFor } from '../content/biomes.ts'
import { defenses } from './level.ts'
import { farmTrees, firstBattle, worldVersion } from './opening-level.ts'
import { assignPatrols, productionPlots } from './settlement-ground.ts'
import { random } from '../random.ts'
import { cellAt, center, tile, walkable, type Ground } from '../terrain.ts'
import { projection, siteSpec, type Level, type Point } from '../world.ts'
import { battleRoads } from './battle-roads.ts'
import { mix } from './campaign-base.ts'
import { segmentDepth, segmentIndex, type Segment } from './world-grid.ts'
import { districtWater } from './world-relief.ts'
import type { Ridge } from './world-scenery.ts'
import { townReach, type GeneratedWorld, type WorldSite, type WorldSurface } from './world-network.ts'

export type GroundLot = Point & { radius: number }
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

export function worldTrees(world: WorldSurface, left: number, top: number, right: number, bottom: number,
  lots: readonly GroundLot[], footpaths: (x: number, y: number) => number, spacing: number) {
  const result: (Point & { inferno: boolean, pine: boolean, variant: number })[] = []
  if (spacing === 48 && left < 384 && top < 264 && right > -384 && bottom > -264) {
    for (const tree of farmTrees(world.seed)) {
      if (tree.x >= left && tree.x < right && tree.y >= top && tree.y < bottom) result.push(tree)
    }
  }
  const stride = spacing / 48
  for (let row = Math.floor(top / spacing); row <= Math.floor(bottom / spacing); row++) {
    for (let col = Math.floor(left / spacing); col <= Math.floor(right / spacing); col++) {
      const sample = mix(world.seed ^ Math.imul(col, 8397643) ^ Math.imul(row, 4808153))
      const cellX = col * stride + sample % stride, cellY = row * stride + (sample >>> 12) % stride
      const roll = random(mix(world.seed ^ Math.imul(cellX, 73856093) ^ Math.imul(cellY, 19349663)))
      const x = cellX * 48 + roll(4) * tile + tile / 2
      const y = cellY * 48 + roll(4) * tile + tile / 2
      if (x < left || x >= right || y < top || y >= bottom) continue
      if (Math.abs(x) < 384 && Math.abs(y) < 264) continue
      const z = world.relief.elevation(x, y)
      const rain = world.relief.moisture(x, y, z), warmth = world.relief.temperature(x, y, z)
      const heat = world.relief.inferno(x, y), wet = world.water.wetness(x, y, z)
      const inferno = heat > .27 + roll(62) / 100
      if (z < 20 || wet > -19 || world.rockAt(x, y, 16) || world.fire(x, y, heat, wet) > -5) continue
      const grove = world.relief.vegetation(x, y)
      const patch = world.relief.smooth(x / 179 + 63, y / 151 - 24)
      const cover = (inferno ? .39 + grove * 1.15 : .24 + grove * 1.55 + rain * .52 - Math.max(0, .22 - warmth))
        + .43 * patch
      // Scattered garden trees and outcrops punctuate otherwise open villages.
      const rare = lots.length && sample % 100 < 11 && lots.some(lot => Math.hypot(x - lot.x, y - lot.y) < lot.radius + 157)
      if (cover < .47 + roll(45) / 100 && !rare) continue
      if (world.roadAt(x, y) > -30 || footpaths(x, y) > -21 || lots.some(lot =>
        Math.hypot(x - lot.x, y - lot.y) <= lot.radius + 22)) continue
      const pine = Math.hypot(x, y) > 850 && world.relief.smooth(x / 940, y / 750 + 33) + .64 - warmth > (roll(100) - 74) / 100
      result.push({ x, y, inferno, pine, variant: roll(30) })
    }
  }
  return result
}

export function worldDistrict(world: GeneratedWorld, site: WorldSite, patrols = true): Level {
  if (!site.id) return firstBattle(world.seed)
  const level = defenses(site.seed, site.difficulty, site)
  const { width, height, buildings, towers, fort, guards } = level
  const { lowland } = biomeFor(site.biome).landscape
  const bounds = { width, height }
  const worldCenter = { x: site.x, y: site.y }
  const toWorld = (p: Point) => ({ x: p.x + site.x, y: p.y + site.y })
  const local = (p: Point) => ({ x: p.x - site.x, y: p.y - site.y })
  const roads = world.nearbyRoads(site.x, site.y, width, height)
  const ridges = world.ridges.filter(ridge => Math.abs(ridge.x - site.x) < width / 2 + ridge.radius + 192
    && Math.abs(ridge.y - site.y) < height / 2 + 320 + ridge.rise / projection + ridge.depth)
  const lots = [...buildings, ...towers].map((p, i) => ({ ...toWorld(p), radius: siteSpec(level, i).radius + 18 }))
  for (const guard of guards) lots.push({ ...toWorld(guard), radius: 36 })
  if (fort) lots.push({ ...toWorld(buildings[fort.keep]), radius: 194 })
  const ground: Ground[] = Array.from({ length: width * height / tile ** 2 }, (_, i) => {
    const { x, y } = toWorld(center(bounds, i))
    if (world.bridgeAt(x, y) > 4) return lowland
    const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
    if (wet > -5) return terrainId.water
    if (world.fire(x, y, world.relief.inferno(x, y), wet) > 0) return terrainId.lava
    return world.rockAt(x, y, 0) ? terrainId.mountain : lowland
  })
  const samples = (pieces: readonly Segment[]) => pieces.flatMap(({ a, b }) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 4))
    return Array.from({ length: steps + 1 }, (_, i) => local({ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }))
  }).filter(p => Math.abs(p.x) <= width / 2 + 256 && Math.abs(p.y) <= height / 2 + 256)
  const mainRoads = samples(roads)
  const junctions = mainRoads.filter(p => Math.hypot(p.x, p.y) < 330)
  const localRoads = battleRoads(level, [], random(site.seed), junctions)
  const paths = [...localRoads.trail, ...localRoads.paths].map(p => {
    const a = toWorld(p)
    return { a, b: a, radius: 6 }
  })
  const nearPath = segmentIndex(paths, 24, 48)
  const footpath = (x: number, y: number) => segmentDepth(x, y, nearPath(x, y))
  const cells = [...ground]
  for (const tree of worldTrees(world, site.x - width / 2, site.y - height / 2, site.x + width / 2, site.y + height / 2, lots, footpath, 48)) {
    const { x, y } = local(tree)
    const i = cellAt(bounds, x, y)
    if (walkable(cells[i])) cells[i] = tree.inferno ? terrainId.needle : terrainId.tree
  }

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
