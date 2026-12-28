import { campaignTerrain, describeSite } from './campaign-terrain.ts'
import {
  capitalSite, gridPosition, identity, isCampaignLayout, latestLayout, mix, namingRoll, rowHeight, spacing,
  type CampaignLayout, type Location,
} from './campaign-base.ts'
import type { Point } from '../world.ts'
import { intersects, network } from './roads.ts'
import { regionalRoads } from './regional-roads.ts'
import { settlementRegions } from './settlement-regions.ts'

export { battleBearings, battlefield, rowHeight, spacing, type Location } from './campaign-base.ts'

function settlementKind(difficulty: number): Location['kind'] {
  if (difficulty >= 12) return 'Fortress'
  if (difficulty >= 8) return 'Stronghold'
  if (difficulty >= 5) return 'Castle'
  if (difficulty === 4) return 'City'
  if (difficulty === 3) return 'Town'
  if (difficulty === 2) return 'Village'
  return 'Farmstead'
}

export function createKingdom(seed: number, layout: CampaignLayout) {
  if (!isCampaignLayout(layout)) throw new RangeError(`Unknown campaign layout ${layout}`)
  const terrain = campaignTerrain(seed)
  const { height, river } = terrain
  const turn = seed & 1 ? 1 : -1
  const path = [[0, 0], [-1, 0], [-1, turn], [0, turn * 2], [1, turn * 2]]
  const steps = new Map(path.map(([x, y], i) => [identity(x, y), i + 1]))

  function location(col: number, row: number, point: Point, battleSeed: number,
    step: number | undefined, rank: Location['kind'] | undefined) {
    const roll = namingRoll(battleSeed)
    const difficulty = step ?? Math.max(4, Math.round(1.45 * (Math.hypot(point.x, point.y) / spacing)) + 1 + roll(3))
    return describeSite(terrain, col, row, point, battleSeed, difficulty, rank ?? settlementKind(difficulty), roll)
  }

  const capital = capitalSite(seed)
  const sites = new Map<number, Location>()
  function at(col: number, row: number): Location {
    const id = identity(col, row)
    if (id === capital.id) return capital
    const cached = sites.get(id)
    if (cached) return cached
    const battleSeed = mix(seed ^ id)
    const site = location(col, row, gridPosition(terrain, col, row, battleSeed), battleSeed, steps.get(id), undefined)
    if (sites.size >= 4096) sites.delete(sites.keys().next().value!)
    sites.set(id, site)
    return site
  }

  // Clockwise from east. Adjacent triples also define the shared corners of each territory.
  function neighbors({ col, row }: Location) {
    const east = col + (row & 1)
    return [
      at(col + 1, row), at(east, row + 1), at(east - 1, row + 1),
      at(col - 1, row), at(east - 1, row - 1), at(east, row - 1),
    ]
  }
  const trail = path.map(([col, row]) => at(col, row))
  if (layout === latestLayout) {
    const opening = trail.map((site, i) => ({ ...site, id: identity(i, 0), col: i, row: 0 }))
    const regions = settlementRegions(seed, height, river, opening, (col, row, point, rank) =>
      location(col, row, point, mix(seed ^ identity(col, row)), undefined, rank))
    return { ...terrain, layout, at: regions.at, sitesIn: regions.sitesIn,
      ...regionalRoads(regions.region, height, river, opening), capital: opening[0], trail: opening }
  }

  function sitesIn(west: number, north: number, east: number, south: number) {
    const result: Location[] = []
    for (let row = Math.floor(north / rowHeight) - 1; row <= Math.ceil(south / rowHeight) + 1; row++) {
      for (let col = Math.floor(west / spacing) - 1; col <= Math.ceil(east / spacing) + 1; col++) {
        const site = at(col, row)
        if (site.x >= west && site.x <= east && site.y >= north && site.y <= south) result.push(site)
      }
    }
    return result
  }

  const roads = network(at, neighbors, height, river, trail)
  function roadsIn(west: number, north: number, east: number, south: number) {
    const reach = 282
    return sitesIn(west - reach, north - reach, east + reach, south + reach).flatMap(site =>
      roads(site).filter(road => road.a.id === site.id && intersects(road, west, north, east, south)))
  }
  return { ...terrain, layout, at, neighbors, roads, sitesIn, roadsIn, capital: trail[0], trail }
}

export type Kingdom = ReturnType<typeof createKingdom>

export function frontier(world: Kingdom, owned: ReadonlyMap<number, Location>) {
  return new Set(frontierSites(world, owned).keys())
}

export function frontierSites(world: Kingdom, owned: ReadonlyMap<number, Location>) {
  if (!owned.size) return new Map([[world.capital.id, world.capital]])
  const targets = new Map<number, Location>()
  for (const site of owned.values()) {
    for (const { a, b } of world.roads(site)) {
      const next = a.id === site.id ? b : a
      if (!owned.has(next.id)) targets.set(next.id, next)
    }
  }
  return targets
}
