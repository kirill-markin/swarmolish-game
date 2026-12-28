import type { Location } from './campaign.ts'
import { intersects, survey, type Road } from './roads.ts'
import { regionAt, regionSize, siteRegion } from './settlement-regions.ts'

type Field = (x: number, y: number) => number
type Region = (x: number, y: number) => readonly Location[]
const half = regionSize / 2
const curveOverhang = regionSize * .20
const cacheLimit = 192
const length = (a: Location, b: Location) => Math.hypot(a.x - b.x, a.y - b.y)

export function regionalRoads(region: Region, height: Field, river: Field, trail: Location[]) {
  const cache = new Map<string, Road[]>()
  const opening = new Set(trail.slice(0, -1).map(site => site.id))
  let trailRoads: Road[] | undefined
  const trailEdges = () => trailRoads ??= trail.slice(1).map((b, i) => survey(trail[i], b, height, river, 20))
  const byCost = (a: Road, b: Road) => a.cost - b.cost
  const route = (a: Location, b: Location) => survey(a, b, height, river, Math.max(20, Math.ceil(length(a, b) / 13)))
  const openSites = (x: number, y: number) => region(x, y).filter(site => !opening.has(site.id))

  function inside(x: number, y: number) {
    const sites = openSites(x, y)
    const candidates = sites.flatMap((a, i) => sites.slice(i + 1).map(b => route(a, b))).sort(byCost)
    const result = !x && !y ? [...trailEdges()] : []
    const components = new Map<number, number>()
    const pairs = new Set<Road>()
    function root(id: number): number {
      const parent = components.get(id)
      return parent === undefined ? id : root(parent)
    }
    function link(road: Road) {
      const a = root(road.a.id), b = root(road.b.id)
      if (a !== b) components.set(a, b)
      pairs.add(road)
      result.push(road)
    }
    const hub = sites[0]
    const branches = !x && !y ? 3 : hub.kind === 'Castle' || hub.kind === 'Stronghold' || hub.kind === 'Fortress' ? 2 : 0
    if (branches) candidates.filter(({ a, b }) => a.id === hub.id || b.id === hub.id).slice(0, branches).forEach(link)
    for (const road of candidates) {
      if (pairs.has(road)) continue
      const { a, b } = road
      if (root(a.id) !== root(b.id) || (!road.barrier && length(a, b) < 225 && (a.seed ^ b.seed) % 8 === 0)) link(road)
    }
    return result
  }

  function crossing(x: number, y: number, dx: number, dy: number) {
    const others = openSites(x + dx, y + dy)
    const pairs = openSites(x, y).flatMap(a => others.map(b => ({ a, b, length: length(a, b) })))
    pairs.sort((a, b) => a.length - b.length)
    const [pass] = pairs.slice(0, 5).map(({ a, b }) => route(a, b)).sort(byCost)
    return [pass]
  }

  function chunk(x: number, y: number, dx: number, dy: number) {
    const key = [x, y, dx, dy].join(',')
    let list = cache.get(key)
    if (!list) {
      list = dx || dy ? crossing(x, y, dx, dy) : inside(x, y)
      if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value!)
      cache.set(key, list)
    }
    return list
  }

  function roads(site: Location) {
    if (opening.has(site.id)) return trailEdges().filter(({ a, b }) => a.id === site.id || b.id === site.id)
    const { x, y } = siteRegion(site)
    return [...chunk(x, y, 0, 0), ...chunk(x, y, 1, 0), ...chunk(x, y, 0, 1),
      ...chunk(x - 1, y, 1, 0), ...chunk(x, y - 1, 0, 1)]
      .filter(({ a, b }) => a.id === site.id || b.id === site.id)
  }

  function roadsIn(west: number, north: number, east: number, south: number) {
    const result: Road[] = []
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) {
      const overX = curveOverhang * (1 + dy), overY = curveOverhang * (1 + dx)
      for (let y = regionAt(north - dy * regionSize - overY); y <= regionAt(south + overY); y++) {
        for (let x = regionAt(west - dx * regionSize - overX); x <= regionAt(east + overX); x++) {
          result.push(...chunk(x, y, dx, dy).filter(road => intersects(road, west, north, east, south)))
        }
      }
    }
    return result
  }

  return { roads, roadsIn }
}
