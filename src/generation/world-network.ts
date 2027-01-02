import { impactTerrain } from './impact-terrain.ts'
import type { Scar } from './scars.ts'
import { settlementLand, townBridge, type Riverfront } from './settlement-land.ts'
import { biomeFor, biomeId } from '../content/biomes.ts'
import { defaultMode, gameModes, type GameMode } from '../game-mode.ts'
import { approachMargin, districtBounds, giantRadius, giantReserve, metropolisSize, wantsOutwork } from './settlement-size.ts'
import { blocksMetropolis, rankSettlements, settlement, type SettlementFootprint } from './settlement-rank.ts'
import { cityBridges } from './city-river.ts'
import { settlementRoutes } from './settlement-plan.ts'
import { planWards, reserveWards, wardReserve } from './city-wards.ts'
import { capitalSpacing, settlementBiome } from './capitals.ts'
import { westernTrail } from './western-trail.ts'
import { capitalSite, identity, mix, namingRoll, siteName, type Location, type WorldLayout } from './campaign-base.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { random } from '../random.ts'
import { groveClearance } from './world-trees.ts'
import { minQueue, segmentDepth, segmentIndex, worldCols, worldStep, type Segment } from './world-grid.ts'
import { campaignSurface, campaignTerrain, villageSpacing, westernVillage, type OpeningSites } from './campaign-start.ts'
import { type drainage, unitInterval, waterways, type WaterGrid, type WorldRelief } from './world-relief.ts'
import { lavaDepth, ridgeHit, ridgeTerrain, worldRidges, type Ridge } from './world-scenery.ts'
import type { Point } from '../world.ts'
import type { RecordedDistrict } from './world-settlements.ts'

type Waters = ReturnType<typeof waterways>
export type WorldSite = Location & {
  fortified?: true
  regiments?: true
  giant?: true
  wards?: readonly (Point & { radius: number, roadside?: true })[]
  landmark?: Point & { radius: number, kind: 'lake' | 'lava' | 'peak' | 'river' }
  channel?: readonly Segment[]
  potential?: number
  capitalPotential?: number
  floodedEdge?: true
  openingVillage?: 'small' | 'large'
  starterVillage?: true, outworkReserve?: number, bank?: Riverfront, cliff?: true, valley?: true,
  cell: number, environment: string, roadRadius: 11 | 15, footprint: SettlementFootprint
}
export type RoadSurface = 'trail' | 'dirt' | 'gravel' | 'paving'
export type RoadPiece = Segment & { bridge: boolean, local?: boolean } & (
  | { surface: 'paving', offset: number }
  | { surface: Exclude<RoadSurface, 'paving'> }
)
export type WorldRoad = { a: WorldSite, b: WorldSite, points: readonly Point[], pieces: readonly RoadPiece[] }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function environment(relief: WorldRelief, river: number, x: number, y: number, z: number) {
  const warmth = relief.temperature(x, y, z), rain = relief.moisture(x, y, z)
  if (warmth < .16) return z > 1800 ? 'Alpine' : 'Tundra'
  if (rain < .29) return z > 1250 ? 'Dry highlands' : 'Dry basin'
  if (river > -1100) return rain > .62 ? 'Floodplain' : 'River valley'
  if (z < 360) return rain > .64 ? 'Wet coast' : 'Coastal plain'
  if (z > 1880) return 'Highlands'
  return rain > .61 ? 'Woodlands' : 'Grasslands'
}

function settlements(relief: WorldRelief, water: Waters, heightsAt: Float32Array, opening: OpeningSites | undefined, capitals: readonly number[]) {
  const { gridPoint, worldRows } = relief.grid
  const sites: WorldSite[] = []
  const occupied = new Uint8Array(heightsAt.length)
  const usedNames = new Set([capitalSite(relief.seed).name])
  const biomeAt = settlementBiome(relief)
  // Stamp valley distances onto planning cells once, without a second
  // spatial index containing every river reach in each neighboring bucket.
  const streams = new Float32Array(heightsAt.length).fill(-1100)
  for (const { a, b, radius } of water.rivers) {
    const reach = 1100 + radius
    const left = Math.max(0, Math.ceil((Math.min(a.x, b.x) - reach - relief.grid.left) / worldStep - .5))
    const right = Math.min(worldCols - 1, (Math.max(a.x, b.x) + reach - relief.grid.left) / worldStep - .5)
    const top = Math.max(0, Math.ceil((Math.min(a.y, b.y) - reach - relief.grid.top) / worldStep - .5))
    const bottom = Math.min(worldRows - 1, (Math.max(a.y, b.y) + reach - relief.grid.top) / worldStep - .5)
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const cell = row * worldCols + col
        streams[cell] = Math.max(streams[cell], radius - Math.sqrt(distanceToSegmentSquared(gridPoint(cell), a, b)))
      }
    }
  }
  function place(cell: number, col: number, row: number, kind: 'Farmstead' | 'Village' | 'Metropolis' | 'Capital', roadRadius: WorldSite['roadRadius']) {
    const id = identity(col, row), seed = mix(relief.seed ^ id)
    const { x, y } = gridPoint(cell), z = heightsAt[cell]
    // Mark the exclusion disc once instead of searching all earlier sites per probe.
    const spacing = kind === 'Capital' ? capitalSpacing : kind === 'Metropolis' ? metropolisSize(relief.layout).spacing : villageSpacing
    const reach = Math.floor(spacing / worldStep)
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const c = cell % worldCols + i
        if (c >= 0 && c < worldCols && Math.hypot(i, j) * worldStep < spacing) occupied[cell + j * worldCols + i] = 1
      }
    }
    const land = environment(relief, streams[cell], x, y, z)
    const { id: biome, occupant: race, placeNames } = kind === 'Metropolis'
      ? biomeFor(biomeId.grassland) : biomeAt(x, y)
    const nameRoll = namingRoll(seed)
    let name = siteName(placeNames, nameRoll)
    if (usedNames.has(name)) {
      const qualifiers = ['North', 'South', 'East', 'West', 'High', 'Lower', 'Old', 'Upper']
      for (let i = 0; i < 16 && usedNames.has(name); i++) name = qualifiers[nameRoll(qualifiers.length)] + ' ' + siteName(placeNames, nameRoll)
      if (usedNames.has(name)) name += ` ${id}`
    }
    usedNames.add(name)
    const size = kind === 'Capital'
      ? { giant: true, kind: 'Metropolis', footprint: { scale: 'metropolis', radius: giantRadius } } as const
      : settlement(kind)
    const site: WorldSite = { id, cell, col, row, x, y, seed, environment: land, name,
      race, biome, roadRadius, difficulty: 0, ...size }
    sites.push(site)
    return site
  }
  if (opening) {
    place(opening.city, -2, 0, 'Metropolis', 15)
    place(opening.farm, -3, 0, 'Farmstead', 11)
    if (opening.villages) {
      place(opening.villages[0], -3, 1, 'Village', 11).openingVillage = 'small'
      place(opening.villages[1], -3, 2, 'Village', 15).openingVillage = 'large'
    }
  }
  capitals.forEach((cell, index) => place(cell, -4 - index, 0, 'Capital', 15))
  const stride = 4
  const regionSize = 6500 + mix(relief.seed ^ 0xc9519) % 9500
  for (let row = 2; row < worldRows - stride; row += stride) {
    for (let col = 2; col < worldCols - stride; col += stride) {
      const id = identity(col, row), seed = mix(relief.seed ^ id)
      const roll = random(seed)
      const centerX = col + roll(stride), centerY = row + roll(stride)
      const center = gridPoint(centerY * worldCols + centerX)
      const cluster = relief.smooth(center.x / 2900 - 20, center.y / 2600 + 34)
      const region = relief.layout !== 3 ? relief.smooth(center.x / regionSize + 71, center.y / regionSize - 19) : 0
      if (roll(100) >= 43 + cluster * 58 + region * 47) continue
      let best: { cell: number, score: number } | undefined
      for (let j = -2; j <= 2; j++) {
        for (let i = -2; i <= 2; i++) {
          const cell = (centerY + j) * worldCols + centerX + i
          if (occupied[cell]) continue
          const { x, y } = gridPoint(cell), z = heightsAt[cell]
          const wet = water.wetness(x, y, z)
          if (Math.hypot(x, y) < 1150 || Math.hypot(x - westernVillage.x, y - westernVillage.y) < villageSpacing || z < 72 || z > 3730 || wet > -24 || lavaDepth(relief, x, y, relief.inferno(x, y), wet) > -10) continue
          if (streams[cell] > -614) continue
          const probes = [[-152, -125], [-152, 125], [152, -125], [152, 125]]
          const heights = probes.map(([dx, dy]) => relief.elevation(x + dx, y + dy))
          if (probes.some(([dx, dy], k) => water.wetness(x + dx, y + dy, heights[k]) > -15)) continue
          const grade = Math.max(...heights) - Math.min(...heights)
          if (grade > 315) continue
          const bank = Math.max(0, 1 + streams[cell] / 1100)
          const coast = Math.max(0, 1 - Math.abs(z - 230) / 580)
          const score = 2.4 * bank + 1.65 * coast - grade / 250 - Math.hypot(i, j) / 2.5
          if (!best || score > best.score) best = { cell, score }
        }
      }
      if (!best) continue
      place(best.cell, col, row, 'Farmstead', roll(100) <= 28 ? 11 : 15)
    }
  }
  if (!sites.length) throw new RangeError('The world seed has no dry settlement sites')
  return sites
}

function roadNetwork(relief: WorldRelief, water: Waters, sites: WorldSite[], ridges: readonly Ridge[]) {
  const { gridPoint, gridNeighbors, worldRows } = relief.grid
  const count = worldCols * worldRows
  const cost = new Float32Array(count)
  const reliefAtNode = new Float32Array(count)
  const rock = ridgeTerrain(ridges)
  function blocked(x: number, y: number, z: number) {
    if (Math.hypot(x, y) < 780 || z <= 0 || rock(x, y, 40)) return true
    const still = water.stillWater(x, y, z)
    return still > -13 || lavaDepth(relief, x, y, relief.inferno(x, y), Math.max(still, water.riverAt(x, y))) > -5
  }
  const fixed = new Map(sites.map(site => [site.cell, site]))
  const node = Array.from({ length: count }, (_, i) => {
    const anchor = fixed.get(i)
    if (anchor) return { x: anchor.x, y: anchor.y }
    const { x, y } = gridPoint(i)
    return {
      x: x + 157 * relief.smooth(x / 760 + 72, y / 640),
      y: y + 149 * relief.smooth(x / 640 - 39, y / 780),
    }
  })
  for (let i = 0; i < count; i++) {
    const { x, y } = node[i], z = reliefAtNode[i] = relief.elevation(x, y)
    cost[i] = !fixed.has(i) && blocked(x, y, z) ? Infinity
      : 1 + Math.max(0, relief.vegetation(x, y)) * .2 + Number(water.riverAt(x, y) > -16) * 2.7 + Math.max(0, z - 1200) / 2400
  }
  const scores = new Float32Array(count).fill(Infinity), previous = new Int32Array(count)
  const visited = new Uint8Array(count)
  const touched: number[] = []

  function traverse(a: Point, b: Point) {
    const steps = Math.max(1, Math.ceil(distance(a, b) / 44))
    for (let i = 0; i <= steps; i++) {
      const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps
      if (blocked(x, y, relief.elevation(x, y))) return false
    }
    return true
  }

  // Neighboring routes often try the same passes in both directions.
  const crossings = new Int8Array(count * 4)
  function edgeKey(i: number, j: number) {
    const delta = Math.abs(i - j)
    return 4 * Math.min(i, j) + (delta === 1 ? 0 : delta - worldCols + 2)
  }

  function clearEdge(i: number, j: number) {
    const key = edgeKey(i, j)
    if (!crossings[key]) crossings[key] = traverse(node[i], node[j]) ? 1 : -1
    return crossings[key] > 0
  }

  function search(a: WorldSite, b: WorldSite, limit: number, budget: number) {
    const queue = minQueue()
    for (const index of touched) {
      scores[index] = Infinity
      visited[index] = 0
    }
    touched.length = 0
    touched.push(a.cell)
    scores[a.cell] = 0
    queue.push(a.cell, distance(a, b) / worldStep)
    let explored = 0
    while (queue.size && explored < budget) {
      const { index, score } = queue.pop()
      if (score > limit) return
      if (visited[index]) continue
      if (index === b.cell) return explored
      visited[index] = 1
      explored++
      const from = node[index]
      gridNeighbors(index, next => {
        if (visited[next] || !Number.isFinite(cost[next])) return
        const to = node[next]
        const length = Math.max(.25, distance(from, to) / worldStep)
        const rise = Math.abs(reliefAtNode[index] - reliefAtNode[next]) / (worldStep * length)
        const candidate = scores[index] + length * (cost[next] + 8 * rise ** 2)
        if (candidate >= scores[next]) return
        if (relief.layout !== 3 ? crossings[edgeKey(index, next)] < 0 : !clearEdge(index, next)) return
        if (scores[next] === Infinity) touched.push(next)
        scores[next] = candidate
        previous[next] = index
        queue.push(next, candidate + distance(to, b) / worldStep)
      })
    }
    // Layout 3 accepted a discovered destination even on its last expansion.
    if (relief.layout === 3 && scores[b.cell] !== Infinity) return explored
  }

  // Check fine terrain only along promising routes. A failed pass marks
  // the blocked edges for all later searches, including other towns.
  function path(a: WorldSite, b: WorldSite) {
    const limit = distance(a, b) / worldStep * 4 + 8
    let budget = 4900
    while (budget > 0) {
      const explored = search(a, b, limit, budget)
      if (explored === undefined) return
      budget -= explored
      const points: Point[] = [b]
      let open = true
      for (let at = b.cell; at !== a.cell; at = previous[at]) {
        if (!clearEdge(previous[at], at)) open = false
        points.push(previous[at] === a.cell ? a : node[previous[at]])
      }
      if (!open) continue
      points.reverse()
      return { points, cost: scores[b.cell] }
    }
  }

  const spacing = new Map<number, number>()
  const pairs = new Map<string, { a: WorldSite, b: WorldSite }>()
  const reach = 9200
  const findSites = segmentIndex(sites.map(a => ({ a, b: a, radius: reach })), 0, reach)
  for (const a of sites) {
    const nearby = findSites(a.x, a.y).map(piece => piece.a)
      .filter(b => b !== a && distance(a, b) <= reach).sort((b, c) => distance(a, b) - distance(a, c))
    spacing.set(a.id, Math.min(Math.hypot(a.x, a.y), nearby.length ? distance(a, nearby[0]) : Infinity))
    const across = nearby.find(b => b.race !== a.race)
    const nearest = [...new Set([...nearby.slice(0, 4), ...(across ? [across] : [])])]
    for (const b of nearest) {
      const [first, second] = a.id < b.id ? [a, b] : [b, a]
      pairs.set(first.id + ',' + second.id, { a: first, b: second })
    }
  }
  const candidates = [...pairs.values()].flatMap(({ a, b }) => {
    const route = path(a, b)
    return route ? [{ a, b, ...route }] : []
  }).sort((a, b) => a.cost - b.cost)
  const components = new Map<number, number>()
  const degree = new Map<number, number>()
  const routes: Omit<WorldRoad, 'pieces'>[] = []
  function root(id: number): number {
    const parent = components.get(id)
    return parent === undefined ? id : root(parent)
  }
  for (const { a, b, points: nodes, cost } of candidates) {
    const first = root(a.id), second = root(b.id)
    const da = degree.get(a.id) ?? 0, db = degree.get(b.id) ?? 0
    if (first === second && (da > 2 || db > 2 || (mix(a.seed ^ b.seed) % 3) !== 0 || cost * worldStep > distance(a, b) * 1.85)) continue
    if (first !== second) components.set(first, second)
    degree.set(a.id, da + 1)
    degree.set(b.id, db + 1)
    routes.push({ a, b, points: soften(nodes, traverse) })
  }
  return { routes, spacing }
}

function soften(points: Point[], dry: (a: Point, b: Point) => boolean) {
  const result = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1]
    const before = { x: .43 * a.x + .57 * b.x, y: .43 * a.y + .57 * b.y }
    const after = { x: .43 * c.x + .57 * b.x, y: .43 * c.y + .57 * b.y }
    const curve = Array.from({ length: 8 }, (_, j) => {
      const t = j / 7, s = 1 - t
      return { x: s * s * before.x + 2 * s * t * b.x + t * t * after.x,
        y: s * s * before.y + 2 * s * t * b.y + t * t * after.y }
    })
    if (dry(result.at(-1)!, before) && dry(after, c)
      && curve.every((point, j) => !j || dry(curve[j - 1], point))) result.push(...curve)
    else {
      // A narrow pass may only have room for a shorter bend.
      const bend = curve.map(p => ({ x: b.x + (p.x - b.x) * .38, y: b.y + (p.y - b.y) * .38 }))
      if (bend.every((point, j) => dry(j ? bend[j - 1] : result.at(-1)!, point)) && dry(bend.at(-1)!, c)) result.push(...bend)
      else result.push(b)
    }
  }
  result.push(points.at(-1)!)
  return result
}

function roadSurface(a: WorldSite, b: WorldSite): RoadSurface {
  if (!a.id || !b.id) return 'trail'
  if (a.kind === 'Farmstead' || b.kind === 'Farmstead') return 'dirt'
  const paved = (site: WorldSite) => site.kind !== 'Village' && site.kind !== 'Town'
  if (paved(a) || paved(b)) return 'paving'
  return a.kind === 'Village' && b.kind === 'Village' ? 'dirt' : 'gravel'
}

function roadPieces(points: readonly Point[], water: Waters, from: WorldSite, to: WorldSite) {
  const radius = Math.min(from.roadRadius, to.roadRadius)
  const surface = roadSurface(from, to)
  const pieces: RoadPiece[] = []
  let offset = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    const length = distance(a, b)
    const steps = Math.ceil(length / 36)
    let start = a
    for (let j = 1; j <= steps; j++) {
      const end = { x: a.x + (b.x - a.x) * j / steps, y: a.y + (b.y - a.y) * j / steps }
      const bridge = Math.max(water.riverAt(start.x, start.y), water.riverAt(end.x, end.y),
        water.riverAt((start.x + end.x) / 2, (start.y + end.y) / 2)) > -radius
      const piece = { a: start, b: end, bridge, radius: bridge ? Math.max(19, radius) : radius }
      pieces.push(surface === 'paving' ? { ...piece, surface, offset } : { ...piece, surface })
      offset += length / steps
      start = end
    }
  }
  // The road shoulder can graze a bank without the route crossing water.
  // Keep the approaches at both ends only if the centerline actually gets wet.
  for (let i = 0; i < pieces.length;) {
    if (!pieces[i].bridge) {
      i++
      continue
    }
    const first = i
    let crosses = false
    while (i < pieces.length && pieces[i].bridge) {
      const { a, b } = pieces[i++]
      if (water.riverAt(a.x, a.y) > 0 || water.riverAt(b.x, b.y) > 0
        || water.riverAt((a.x + b.x) / 2, (a.y + b.y) / 2) > 0) crosses = true
    }
    if (!crosses) {
      for (let j = first; j < i; j++) {
        pieces[j].bridge = false
        pieces[j].radius = radius
      }
    }
  }
  return pieces
}

export type WorldPlan = { seed: number, mode: GameMode, tributaries: Segment[], drainage: ReturnType<typeof drainage>, sites: WorldSite[], roads: WorldRoad[], ridges: Ridge[], capital: WorldSite, crossings: Crossing[] }

export function planWorld(seed: number, layout: WorldLayout, options?: { mode: GameMode, preserved?: number }): WorldPlan {
  const mode = options?.mode ?? defaultMode
  const { relief, grid, opening, capitals } = campaignTerrain(seed, layout)
  const { gridIndex } = relief.grid
  const water = waterways(relief, grid, 0)
  const sites = settlements(relief, water, grid.heights, mode === 'campaign' ? opening : undefined, capitals ?? [])
  const capital: WorldSite = { ...capitalSite(seed), ...settlement('Farmstead'), potential: 64, cell: gridIndex(0, 0), roadRadius: 11, environment: 'Grasslands' }
  const exit: WorldSite = { ...capital, potential: 32, id: identity(-1, 0), col: -1, seed: mix(seed ^ 1),
    ...(gameModes[mode].starterVillage && { starterVillage: true }),
    ...westernVillage, cell: gridIndex(westernVillage.x, westernVillage.y), roadRadius: 15, name: 'Little ' + capital.name, ...settlement('Village'), difficulty: 2 }
  sites.unshift(exit)
  if (layout >= 11) for (const site of sites) {
    site.fortified = true
    if (layout >= 12) site.regiments = true
  }
  const ridges = worldRidges(relief, water, sites)
  const { routes, spacing } = roadNetwork(relief, water, sites, ridges)
  const crossings = connectIslands(sites, routes)
  sites.unshift(capital)
  routes.unshift({ a: capital, b: exit, points: westernTrail(seed) })
  const adjacent = neighbors(sites, routes)
  for (const { site, ...rank } of rankSettlements(sites.slice(2), adjacent, spacing, relief, water, ridges)) {
    Object.assign(site, rank)
  }
  // Only extend the road cut into unclaimed space. Keep the existing settlement ranks and centers.
  for (const site of sites) {
    if (site.kind === 'Metropolis' || !wantsOutwork(site)) continue
    const edge = districtBounds(site).width / 2 - approachMargin
    let room = 168
    for (const other of sites) {
      if (other !== site) room = Math.min(room, distance(site, other) - edge - (districtBounds(other).width / 2 - approachMargin))
    }
    if (room >= 24) site.outworkReserve = Math.floor(room / 24) * 24
  }
  for (const { a, b } of crossings) {
    adjacent.get(a.id)!.add(b)
    adjacent.get(b.id)!.add(a)
  }
  // Legacy saves map addresses in breadth-first order.
  const reached = new Set([capital])
  for (const site of reached) {
    for (const next of adjacent.get(site.id)!) reached.add(next)
  }
  const cities = sites.filter(s => s.kind === 'Metropolis')
  const { reserve } = metropolisSize(layout)
  const terrain = ridges.filter(r => !cities.some(site => blocksMetropolis(r, site, site.giant ? giantReserve : reserve)))
  const tributaries = settlementLand(sites, routes, grid.rivers, terrain, relief, options?.preserved)
  const channels = waterways(relief, { ...grid, rivers: grid.rivers.concat(tributaries) }, 0)
  const roads = routes.map(({ a, b, points }) => ({ a, b, points, pieces: roadPieces(points, channels, a, b) }))
  if (layout >= 10) {
    const streams = grid.rivers.concat(tributaries)
    reserveWards(sites, spacing, streams, terrain)
    const pieces = roads.flatMap(r => r.pieces)
    const survey = worldSurface(seed, pieces, terrain, { ...grid, rivers: streams }, sites)
    planWards(survey, sites, grid.rivers, pieces, terrain, tributaries, settlementRoutes)
  }
  return { seed, mode, tributaries, drainage: grid, sites: [...reached], roads, ridges: terrain, capital, crossings }
}

type Crossing = Pick<WorldRoad, 'a' | 'b'>

export function neighbors(sites: WorldSite[], links: Crossing[]) {
  const edges = new Map(sites.map(site => [site.id, new Set<WorldSite>()]))
  for (const { a, b } of links) {
    edges.get(a.id)!.add(b)
    edges.get(b.id)!.add(a)
  }
  return edges
}

// Grow the connected component by road first. Only the shortest gap to an
// unreachable component becomes a crossing. Never stamp those routes on land.
function connectIslands(sites: WorldSite[], roads: Crossing[]) {
  const edges = neighbors(sites, roads)
  const crossings: Crossing[] = []
  const remaining = new Set(sites)
  const nearest = new Map<WorldSite, { a: WorldSite, cost: number }>()
  let start = sites[0]
  while (remaining.size) {
    const group = new Set([start])
    for (const a of group) {
      remaining.delete(a)
      for (const b of edges.get(a.id)!) group.add(b)
    }
    let best = Infinity
    for (const b of remaining) {
      let cost = nearest.get(b)?.cost ?? Infinity
      for (const a of group) {
        const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2
        if (d < cost) {
          cost = d
          nearest.set(b, { a, cost })
        }
      }
      if (cost < best) {
        best = cost
        start = b
      }
    }
    if (remaining.size) crossings.push({ a: nearest.get(start)!.a, b: start })
  }
  return crossings
}

function smoothMax(a: number, b: number, width: number) {
  const overlap = Math.max(0, width - Math.abs(a - b))
  return Math.max(a, b) + overlap * overlap / (4 * width)
}

const townRadius = 610
const riverBlend = 128
const townBlend = 440
const bankWidth = 80
const shallows = 128
const shoreReach = 4 * bankWidth + shallows
export function townReach(layout: WorldLayout) {
  return (layout >= 10 ? giantReserve : metropolisSize(layout).reserve) + shoreReach + townBlend
}

export function worldSurface(seed: number, pieces: readonly RoadPiece[], ridges: readonly Ridge[], grid: WaterGrid, sites: readonly Pick<WorldSite, 'id' | 'x' | 'y' | 'kind' | 'town' | 'giant' | 'landmark' | 'wards'>[]) {
  const relief = campaignSurface(seed, grid)
  // Keep lakes and the coast outside the clearing. River channels can enter it.
  const { reserve } = metropolisSize(grid.layout)
  const towns = segmentIndex(sites.map(a => ({ a, b: a, radius: a.giant ? giantReserve : a.kind === 'Metropolis' ? reserve : a.wards ? wardReserve : townRadius })), shoreReach + townBlend)
  const pools = sites.flatMap(({ landmark: p }) => p && p.kind !== 'peak' ? [{ a: p, b: p, radius: p.radius }] : [])
  const nearPool = pools.length ? segmentIndex(pools, 100) : undefined
  function basin(x: number, y: number, kind: 'water' | 'lava') {
    let depth = -Infinity
    if (!nearPool) return depth
    for (const { a: p } of nearPool(x, y)) {
      if ((p.kind === 'lava') !== (kind === 'lava')) continue
      const d = Math.hypot(x - p.x, y - p.y)
      if (d > p.radius + 100) continue
      const shore = .84 + .1 * relief.smooth(x / 120, y / 135) + .05 * relief.smooth(y / 56, x / 43)
      depth = Math.max(depth, p.radius * shore - d)
    }
    return depth
  }
  function clearance(x: number, y: number) {
    let land = -Infinity
    for (const { a, radius } of towns(x, y)) {
      const edge = radius - Math.sqrt((x - a.x) ** 2 + (y - a.y) ** 2)
      land = smoothMax(land, edge, townBlend)
    }
    if (land < -shoreReach || land > 30) return -land
    const bank = 1 + .75 * relief.fold(x, y) + .25 * relief.smooth(x / 114, y / 96)
    return -land - bankWidth * bank * bank
  }
  const natural = waterways(relief, grid, riverBlend)
  function shore(x: number, y: number, z: number, bank: number) {
    if (bank < -30) return nearPool ? Math.max(bank, basin(x, y, 'water')) : bank
    const depth = natural.stillWater(x, y, z)
    if (bank >= shallows) return depth
    // Fade back to the seabed before the edge of the local town index.
    const t = unitInterval(bank / shallows)
    const coast = -smoothMax(-depth, -bank, 96)
    return coast + (depth - coast) * t * t * (3 - 2 * t)
  }
  const stillWater = (x: number, y: number, z: number) => shore(x, y, z, clearance(x, y))
  function wetness(x: number, y: number, z: number) {
    const bank = clearance(x, y)
    const still = shore(x, y, z, bank), river = natural.riverAt(x, y)
    if (bank <= 0) return Math.max(still, river)
    // Grove size uses the dry lake bed's -30 floor outside settlement clearings.
    const depth = Math.max(-30, still, river)
    if (river <= -riverBlend || still <= -riverBlend) return depth
    // Round the mouth only where the banks have room to recede.
    const width = riverBlend * (.75 + .25 * relief.smooth(x / 88, y / 75))
    const blend = Math.min(width, 2 * bank, -2 * roadAt(x, y))
    return blend > 0 ? Math.max(depth, smoothMax(still, river, blend)) : depth
  }
  const water = { ...natural, stillWater, wetness }
  function fire(x: number, y: number, heat: number, wet: number) {
    const depth = lavaDepth(relief, x, y, heat, wet)
    const natural = depth <= -30 ? depth : Math.min(clearance(x, y), depth)
    return nearPool ? Math.max(natural, basin(x, y, 'lava')) : natural
  }
  const findRoad = segmentIndex(pieces, groveClearance)
  // A bucket may meet a bridge halfway along a westbound or northbound span.
  // Include its entire deck in route order so every crop starts at the same plank.
  const decks = new Map<RoadPiece, RoadPiece[]>()
  let deck: RoadPiece[] | undefined
  for (const piece of pieces) {
    if (!piece.bridge) {
      deck = undefined
      continue
    }
    const tail = deck?.at(-1)?.b
    if (!deck || tail?.x !== piece.a.x || tail.y !== piece.a.y) deck = []
    deck.push(piece)
    decks.set(piece, deck)
  }
  function nearbyRoads(x: number, y: number, width: number, height: number) {
    const near = new Set<RoadPiece>()
    for (let j = y - height / 2 - 240; j <= y + height / 2 + 240 + worldStep; j += worldStep) {
      for (let i = x - width / 2 - 240; i <= x + width / 2 + 240 + worldStep; i += worldStep) {
        for (const piece of findRoad(i, j)) {
          if (near.has(piece)) continue
          if (piece.bridge) for (const plank of decks.get(piece)!) near.add(plank)
          else near.add(piece)
        }
      }
    }
    return [...near]
  }
  const findBridge = segmentIndex(pieces.filter(piece => piece.bridge), 32)
  const roadAt = (x: number, y: number) => segmentDepth(x, y, findRoad(x, y))
  const bridgeAt = (x: number, y: number) => segmentDepth(x, y, findBridge(x, y))
  const rockAt = ridgeTerrain(ridges)
  const clearing = sites.find(site => !site.x && !site.y)
  return { seed, relief, water, fire, towns, clearing, nearbyRoads, findRoad, roadAt, bridgeAt, ridges, rockAt, originalRockAt: rockAt, indexAt: relief.grid.gridIndex }
}

export type WorldSurface = ReturnType<typeof worldSurface> & { impacts?: ReturnType<typeof impactTerrain> }

// Send the path vertices to tile workers only once. Dense collision samples
// can be reconstructed there instead of cloning tens of thousands of objects.
export function atlasPlan({ seed, mode, sites, ridges, drainage, tributaries, roads }: WorldPlan) {
  const { layout, terrainSeed, lake, rivers } = drainage
  return { seed, mode, sites, ridges, drainage: { layout, terrainSeed, lake, rivers: rivers.concat(tributaries) },
    roads: roads.map(({ a, b, points }) => ({ a, b, points })) }
}

export type AtlasPlan = ReturnType<typeof atlasPlan> & { recorded?: RecordedDistrict, scars?: readonly Scar[] }

export function materializeWorld(plan: AtlasPlan & { tributaries?: Segment[] }) {
  const drainage = plan.tributaries ? { ...plan.drainage, rivers: plan.drainage.rivers.concat(plan.tributaries) } : plan.drainage
  let water: Waters | undefined
  const roads = plan.roads.map((road: WorldRoad | AtlasPlan['roads'][number]) => {
    if ('pieces' in road) return road
    const { a, b, points } = road
    water ??= waterways(campaignSurface(plan.seed, drainage), drainage, 0)
    return { a, b, points, pieces: roadPieces(points, water, a, b) }
  })
  const pieces = roads.flatMap(road => road.pieces)
  for (const site of plan.sites) {
    if (site.bank?.crossing) pieces.push(townBridge(site, site.bank))
    if (site.channel) pieces.push(...cityBridges(site))
  }
  const surface = worldSurface(plan.seed, pieces, plan.ridges, drainage, plan.sites)
  const impacts = impactTerrain(plan.sites, plan.scars ?? [])
  const removed = new Set<Ridge>()
  const world = { ...surface, ...plan, drainage, roads, impacts }
  // Preserve the original survey for settlement generation and tree placement.
  function removeRidges(hit: (ridge: Ridge) => boolean) {
    const before = removed.size
    for (const ridge of world.ridges) if (hit(ridge)) removed.add(ridge)
    if (removed.size === before) return
    world.ridges = world.ridges.filter(ridge => !removed.has(ridge))
    world.rockAt = (x, y, margin) => surface.rockAt(x, y, margin, removed)
  }
  const add = impacts.add
  impacts.add = (scar: Scar) => {
    add(scar)
    if (scar.destroyed) removeRidges(ridge => ridgeHit(ridge, scar))
  }
  if (plan.scars?.some(s => s.destroyed)) removeRidges(ridge => {
    const { x, y, radius } = ridge
    return impacts.crop(x - radius, y - radius, x + radius, y + radius).some(s => ridgeHit(ridge, s))
  })
  return world
}

export type GeneratedWorld = ReturnType<typeof materializeWorld>
