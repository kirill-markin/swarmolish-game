import { diagonalStep, fortPoint, fortGeometry, fortRadius, outworks, protectedGround, worldPoint, type CityWall, type Outwork } from '../fort.ts'
import { perimeterGeometry, cityZones, districtAt, north, south, core, outworkMask, outworkZone, outside as openCountry, insideCity } from '../city-wall.ts'
import { canBreach } from '../content/battle-rules.ts'
import { resolveDamage } from '../content/matchups.ts'
import type { Power } from '../content/units.ts'
import type { BattleInput } from './battle-input.ts'
import { segmentIndex, wallReach, type Barriers, type Section } from './enclosures.ts'
import { cellAt, distanceToSegmentSquared, obstruction, routes, tile } from '../terrain.ts'
import type { Level, Point } from '../world.ts'
import { actionPosition, actionRouteKey, actionStep, attackPosition, inRange, neighboringSizes, type ActionRange, type ActionRoute, type RouteRange, type TileBounds, type navigation } from './navigation.ts'

type ExitRoute = { next: Int32Array, stops: ReadonlyMap<number, Point> }
type Mesh = { terrain: Int8Array, edges: Int8Array, open: (i: number) => boolean }
type Field = {
  next: Int32Array
  goal: Point
  grid: Mesh
  labels?: Int32Array
  frontier?: Int32Array
  exitRoute?: ExitRoute
  entryRoute?: (x: number, y: number) => Point | undefined
}
type Routing = {
  fields: Map<number, Mesh & { routes: Map<string, Field> }>
  blocked: (x: number, y: number, size: number) => boolean
  clearPath: (x: number, y: number, goal: Point, size: number) => boolean
  exterior: ReturnType<ReturnType<typeof navigation>['routesAround']>
}

// Two bits per directed step around defenses. Attack and patrol rules stay outside the cache.
function cacheSteps(
  cols: number, length: number, test: (from: number, to: number) => boolean, resample: (i: number) => void, larger?: Uint16Array,
) {
  const edges = new Uint16Array(length)
  if (larger) for (let i = 0; i < edges.length; i++) {
    // Restore checked bits only for directions known to fit a larger body.
    const clear = larger[i] & 0xaaaa
    edges[i] = clear | (clear >>> 1)
  }
  function passable(from: number, to: number) {
    const delta = to - from
    const slot = delta < -1 ? delta + cols + 1 : delta > 1 ? delta - cols + 6 : delta < 0 ? 3 : 4
    const bit = 1 << (slot * 2)
    if (!(edges[from] & bit)) edges[from] |= test(from, to) ? bit * 3 : bit
    return !!(edges[from] & (bit << 1))
  }
  function refresh({ left, right, top, bottom }: TileBounds) {
    for (let row = top; row <= bottom; row++) {
      const first = row * cols + left, end = row * cols + right + 1
      edges.fill(0, first, end)
      for (let i = first; i < end; i++) resample(i)
    }
  }
  return { edges, passable, refresh }
}

function refreshTerrain({ grids, bounds }: Routing['exterior'], point: Point | undefined, reach: number): void {
  if (!point) return grids.clear()
  for (const [size, grid] of grids) {
    grid.routesByGoal.clear()
    // A step can cross the footprint with both endpoints outside it.
    grid.cache?.refresh(bounds(point, reach + size + 2 * tile))
  }
}

export function createDefenseRoutes(level: BattleInput, hp: readonly number[], barriers: Barriers, nav: ReturnType<typeof navigation>) {
  const buildings = [...level.buildings, ...level.towers]
  const nearby = segmentIndex(buildings)
  const largest = Math.max(0, ...level.sites.map(s => s.radius))
  function clearSites(x: number, y: number, goal: Point, size: number) {
    const start = { x, y }
    return !nearby(start, goal, largest + size, i => hp[i] > 0
      && distanceToSegmentSquared(buildings[i], start, goal) < (size + level.sites[i].radius) ** 2)
  }
  function streets(path: Routing['clearPath']): Routing {
    const clearPath: Routing['clearPath'] = (x, y, goal, size) => path(x, y, goal, size) && clearSites(x, y, goal, size)
    const blocked: Routing['blocked'] = (x, y, size) => !clearPath(x, y, { x, y }, size)
    const exterior = nav.routesAround({ cacheSteps, blocked, clear: clearPath, visible: (from, x, y) => barriers.clearPath(x, y, from, 0) })
    return { fields: new Map(), blocked, clearPath, exterior }
  }
  const lanes = streets(barriers.clearPath)
  const sites = lanes.exterior
  let siege: ReturnType<typeof createSiege> | undefined
  function localRoutes() {
    if (level.fort || level.cityWall) return siege ??= createSiege(level, barriers, nav, lanes, streets(barriers.guardPath))
  }

  function approach(x: number, y: number, goal: Point, size: number, range: ActionRange | undefined) {
    const waypoint = nav.approach(x, y, goal, size, range)
    const local = localRoutes()
    if (local) return local.approach(x, y, goal, size, range, waypoint)
    if (barriers.connected && !barriers.clearPath(x, y, waypoint, size)) {
      return sites.reachableApproach(x, y, goal, size, range) ?? waypoint
    }
    return waypoint
  }

  // Share only the long leg of a march. Each soldier still checks its own step.
  const directions = new Map<number, { goal: Point, power: Power, size: number, point: Point }>()
  function march(x: number, y: number, goal: Point, size: number, band: ActionRange, power: Power, section?: number) {
    const cell = Math.floor(y / 24) * 65536 + Math.floor(x / 24)
    const entry = directions.get(cell)
    if (entry?.goal === goal && entry.size === size && entry.power === power
      && (entry.point.x - x) ** 2 + (entry.point.y - y) ** 2 > 100) return entry.point
    const point = section === undefined ? approach(x, y, goal, size, band) : localRoutes()!.wallApproach(section, x, y, size, power)
    if (point && (point.x - x) ** 2 + (point.y - y) ** 2 > 24 ** 2) directions.set(cell, { goal, power, size, point })
    return point
  }

  function guardApproach(x: number, y: number, goal: Point, size: number, range: RouteRange) {
    const local = localRoutes()
    if (local) return local.guardApproach(x, y, goal, size, range)
    if (range && 'range' in range) return sites.reachableApproach(x, y, goal, size, range)
    const waypoint = approach(x, y, goal, size, range)
    if (!level.terrain || clearSites(x, y, waypoint, size)) return waypoint
    return sites.reachableApproach(x, y, goal, size, range)
  }

  // Open the first shortcut immediately. Further collapses can share the
  // resulting detours until movement ends because they only open paths.
  const demolished: number[] = []
  function reopen(index: number) {
    const site = buildings[index], radius = level.sites[index].radius
    refreshTerrain(sites, site, radius)
    siege?.demolish(site, radius)
  }

  function invalidate(building?: number, section?: Point) {
    directions.clear()
    nav.clearLandings()
    if (building !== undefined) {
      if (demolished.push(building) === 1) reopen(building)
      return
    }
    if (!section) demolished.length = 0
    refreshTerrain(sites, section, 32)
    siege?.invalidate(section)
  }

  function mixedApproach(x: number, y: number, goal: Point, size: number, action: ActionRoute) {
    return (localRoutes()?.mixedApproach ?? sites.reachableApproach)(x, y, goal, size, action)
  }

  function finishTick() {
    directions.clear()
    for (let i = 1; i < demolished.length; i++) reopen(demolished[i])
    demolished.length = 0
  }

  return { clearSites, clear: sites.clear, approach, march, guardApproach, get siege() { return localRoutes() }, mixedApproach, invalidate, finishTick }
}

function reachOf(perimeter: CityWall) {
  return (perimeter.columns + perimeter.rows) * diagonalStep / 2
}

type SiegeRoutes = Pick<ReturnType<typeof siegeMesh>,
  'sectionAhead' | 'wallApproach' | 'approach' | 'guardApproach' | 'mixedApproach' | 'demolish' | 'invalidate'>

function createSiege(
  level: Level, barriers: Barriers, terrain: Pick<ReturnType<typeof navigation>, 'clear' | 'routesAround'>,
  lanes: Routing, guardLanes: Routing,
): SiegeRoutes {
  const yards = outworks(level.cityWall)
  const exterior = terrain.routesAround({ cacheSteps, blocked: barriers.blocked, clear: barriers.clearPath,
    visible: (from, x, y) => barriers.clearPath(x, y, from, 0) })
  const main = siegeMesh(level, barriers, terrain, exterior, lanes, guardLanes)
  if (yards.length < 2) return main

  // Keep the six-unit grid local to each perimeter. Opposite forts would otherwise
  // multiply every cached field across the full width of a capital.
  const meshes = new Map<number, ReturnType<typeof siegeMesh>>()
  const areas = yards.map((yard, i) => ({ ...yard.center, zone: outworkZone(i), reach: reachOf(yard) + 48 }))
  function local(zone: number) {
    if (!zone) return main
    let mesh = meshes.get(zone)
    if (!mesh) {
      const yard = yards.find((_, i) => outworkZone(i) === zone)!
      mesh = siegeMesh(level, barriers, terrain, exterior, { ...lanes, fields: new Map() }, { ...guardLanes, fields: new Map() }, yard)
      meshes.set(zone, mesh)
    }
    return mesh
  }

  function nearby(x: number, y: number) {
    for (const area of areas) {
      if (Math.abs(x - area.x) <= area.reach && Math.abs(y - area.y) <= area.reach) return area.zone
    }
    return 0
  }
  function routes(x: number, y: number, goal: Point) {
    return local(nearby(x, y) || nearby(goal.x, goal.y))
  }
  return {
    sectionAhead: (x, y, goal, size, power) => main.sectionAhead(x, y, goal, size, power, local),
    wallApproach(index, x, y, size, power) {
      const zone = (barriers.sections[index].zones ?? 0) & outworkMask
      return local(zone).wallApproach(index, x, y, size, power)
    },
    approach: (x, y, goal, size, range, point) => routes(x, y, goal).approach(x, y, goal, size, range, point),
    guardApproach: (x, y, goal, size, range) => routes(x, y, goal).guardApproach(x, y, goal, size, range),
    mixedApproach: (x, y, goal, size, action) => routes(x, y, goal).mixedApproach(x, y, goal, size, action),
    demolish(site, radius) {
      main.demolish(site, radius)
      for (const mesh of meshes.values()) mesh.demolish(site, radius)
    },
    invalidate(section) {
      main.invalidate(section)
      for (const mesh of meshes.values()) mesh.invalidate(section)
    },
  }
}

type Border = (x: number, y: number, size: number, power: Extract<Power, { breach: boolean }>, pair: number) => number

function siegeMesh(
  level: Level, barriers: Barriers, terrain: Pick<ReturnType<typeof navigation>, 'clear'>, exterior: Routing['exterior'],
  lanes: Routing, guardLanes: Routing, yard?: Outwork,
) {
  const { cityWall, fort } = level
  const { sections, blocked, clearPath, solid, targets } = barriers
  const perimeter = yard ?? cityWall
  const origin = perimeter?.center ?? level.buildings[fort!.keep]
  const cell = 6
  const cityGeometry = perimeterGeometry(cityWall)
  const extent = perimeter ? reachOf(perimeter) : 120
  // Extend the fine siege grid toward the detached perimeter, keeping the city's cell alignment.
  const post = cityWall?.additionalOutworks?.length ? undefined : cityWall?.outwork
  function shift(axis: 'x' | 'y') {
    if (!post) return 0
    const delta = post.center[axis] - origin[axis]
    const extra = Math.abs(delta) + reachOf(post) - extent
    return Math.sign(delta) * Math.max(0, Math.ceil(extra / (2 * cell))) * cell
  }
  const sx = shift('x'), sy = shift('y')
  const center = { x: origin.x + sx, y: origin.y + sy }
  const half = Math.ceil((extent + Math.max(Math.abs(sx), Math.abs(sy)) + 72) / cell)
  const width = 2 * half + 1
  const edge = half * cell
  const directions = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]
  const { clear: clearTerrain } = terrain
  const queue = new Int32Array(width * width)
  const walls: Routing = { fields: new Map(), blocked, clearPath, exterior }
  const points = Array.from(queue, (_, i) => ({
    x: center.x + (i % width - half) * cell,
    y: center.y + (Math.floor(i / width) - half) * cell,
  }))

  function visible(from: Point, x: number, y: number) {
    return clearPath(x, y, from, 0)
  }

  function mesh(size: number, routing: Routing) {
    let field = routing.fields.get(size)
    if (!field) {
      const { smaller, larger } = neighboringSizes(routing.fields, size)
      const terrain = new Int8Array(points.length).fill(-1)
      function open(i: number) {
        if (terrain[i] < 0) {
          const { x, y } = points[i]
          if (larger?.terrain[i] === 1) terrain[i] = 1
          else if (smaller?.terrain[i] === 0 || routing.blocked(x, y, size) || obstruction(level, x, y, size)) terrain[i] = 0
          else terrain[i] = 1
        }
        return terrain[i] > 0
      }
      const edges = new Int8Array(points.length * directions.length)
      if (larger) {
        for (let i = 0; i < edges.length; i++) if (larger.edges[i] > 0) edges[i] = 1
      }
      field = { terrain, edges, open, routes: new Map() }
      routing.fields.set(size, field)
    }
    return field
  }

  function route(goal: Point, destination: number, source: number, size: number, query: RouteRange, routing: Routing): Field {
    const action = query && 'range' in query ? query : undefined
    const range = query && 'range' in query ? query.range : query
    const field = mesh(size, routing)
    const courtyard = fort && goal === level.buildings[fort.keep]
    const key = action ? actionRouteKey(goal, action)
      : range ? `${destination}/${range.min}/${range.max}` : courtyard ? 'courtyard' : String(destination)
    const cached = field.routes.get(key)
    if (cached?.frontier && cached.next[source] < 0) resume(cached, size, routing, source)
    if (cached && (!range || (cached.goal.x === goal.x && cached.goal.y === goal.y)
      || (!cached.exitRoute && cached.next[source] >= 0 && (cached.next[source] !== source || firingPoint(points[source], goal, range))))) return cached
    const dx = goal.x - center.x, dy = goal.y - center.y
    const outsideX = Math.max(0, Math.abs(dx) - edge)
    const outsideY = Math.max(0, Math.abs(dy) - edge)
    const next = new Int32Array(points.length).fill(-1)
    let end = 0
    if (range) {
      if (outsideX ** 2 + outsideY ** 2 <= range.max ** 2) {
        const left = coordinate(dx - range.max), right = coordinate(dx + range.max)
        const bottom = coordinate(dy + range.max)
        for (let row = coordinate(dy - range.max); row <= bottom; row++) {
          for (let i = row * width + left; i <= row * width + right; i++) {
            if (field.open(i) && firingPoint(points[i], goal, range)
              && (!action?.post || action.post.contains(points[i]))) {
              next[i] = i
              queue[end++] = i
            }
          }
        }
      }
    } else if (courtyard) {
      for (let i = 0; i < next.length; i++) {
        const { x, y } = points[i]
        if (protectedGround(level, x, y, -32) && field.open(i)) {
          next[i] = i
          queue[end++] = i
        }
      }
    } else if (field.open(destination)) {
      next[destination] = destination
      queue[end++] = destination
    }
    const { frontier } = flood(next, field, size, 0, end, goal, action, routing.clearPath, action ? undefined : source)
    // Keep enough routes for simultaneous attacks across a large city without rebuilding them each tick.
    if (!field.routes.has(key) && field.routes.size === 48) field.routes.delete(field.routes.keys().next().value!)
    const result = { next, goal: { ...goal }, grid: field, frontier }
    field.routes.set(key, result)
    return result
  }

  function exitRoute(field: Field, goal: Point, size: number, query: ActionRange | ActionRoute, routing: Routing): ExitRoute {
    const action = 'range' in query ? query : undefined
    if (field.exitRoute) return field.exitRoute
    const next = field.next.slice()
    const stops = new Map<number, Point>()
    const dx = goal.x - center.x, dy = goal.y - center.y
    let end = 0

    function seedExit(i: number): void {
      if (next[i] !== -1 || !field.grid.open(i)) return
      const { x, y } = points[i]
      const waypoint = routing.exterior.reachableApproach(x, y, goal, size, query)
      if (!waypoint) return
      if (!(x === center.x - edge && waypoint.x < x) && !(x === center.x + edge && waypoint.x > x)
        && !(y === center.y - edge && waypoint.y < y) && !(y === center.y + edge && waypoint.y > y)) return
      stops.set(i, waypoint)
      next[i] = i
      queue[end++] = i
    }

    // Prefer edges beyond the fort toward the objective. Other edges serve disconnected pockets.
    for (let i = 0; i < width; i++) {
      if (dx < -edge) seedExit(i * width)
      if (dx > edge) seedExit(i * width + width - 1)
      if (dy < -edge) seedExit(i)
      if (dy > edge) seedExit(next.length - width + i)
    }
    end = flood(next, field.grid, size, 0, end, goal, action, routing.clearPath).end
    const filled = end
    for (let i = 0; i < width; i++) {
      if (dy >= -edge) seedExit(i)
      if (dy <= edge) seedExit(next.length - width + i)
      if (dx >= -edge) seedExit(i * width)
      if (dx <= edge) seedExit(i * width + width - 1)
    }
    flood(next, field.grid, size, filled, end, goal, action, routing.clearPath)
    field.exitRoute = { next, stops }
    return field.exitRoute
  }

  function routeToEntries(
    { routeGrid, nearbyCells, followRoute, clear }: Routing['exterior'],
    entries: readonly Point[], size: number, goal: Point, action: ActionRoute | undefined,
  ): (x: number, y: number) => Point | undefined {
    const { width, height, terrain } = level
    const cols = width / tile
    if (!entries.length || (!terrain && (!Number.isInteger(cols) || height % tile))) return () => undefined
    const grid = routeGrid(size)
    const { centers, layers, passable } = grid
    const step = (from: Point, to: Point) => (!action || actionStep(from, to, goal, action)) && clear(from.x, from.y, to, size)
    const stops = new Map<number, Point>()
    // Keep the exact fine-mesh endpoint, which may sit between terrain tile centers.
    for (const entry of entries) {
      for (const i of nearbyCells(cellAt(level, entry.x, entry.y))) {
        const p = centers[i]
        if (!layers(i) || !outside(p.x, p.y) || !step(p, entry)) continue
        const current = stops.get(i)
        if (!current || (p.x - entry.x) ** 2 + (p.y - entry.y) ** 2 < (p.x - current.x) ** 2 + (p.y - current.y) ** 2) {
          stops.set(i, entry)
        }
      }
    }
    const next = routes(cols, grid, [...stops.keys()], (from, to) =>
      outside(centers[from].x, centers[from].y) && (!action || actionStep(centers[from], centers[to], goal, action)) && passable(from, to))
    const field = { next, stops }
    return (x, y) => followRoute({ x, y }, cellAt(level, x, y), centers, field, step, () => true, action)
  }

  function entryRoute(field: Field, size: number, action: ActionRoute | undefined, routing: Routing) {
    if (!field.entryRoute) {
      // The exterior route needs every reachable point along the mesh boundary.
      resume(field, size, routing)
      const entries: Point[] = []
      const add = (i: number) => {
        if (field.next[i] >= 0) entries.push(points[i])
      }
      for (let i = 0; i < width; i++) {
        add(i)
        add((width - 1) * width + i)
      }
      for (let row = 1; row < width - 1; row++) {
        add(row * width)
        add(row * width + width - 1)
      }
      field.entryRoute = routeToEntries(routing.exterior, entries, size, field.goal, action)
    }
    return field.entryRoute
  }

  function resume(field: Field, size: number, routing: Routing, source?: number) {
    const { next, grid, frontier, goal, labels } = field
    if (!frontier) return
    queue.set(frontier)
    field.frontier = flood(next, grid, size, 0, frontier.length, goal, undefined, routing.clearPath, source, labels).frontier
  }

  function flood(
    next: Int32Array, { edges, open }: Mesh, size: number, start: number, end: number, goal: Point, action: ActionRoute | undefined,
    clear: Routing['clearPath'], source?: number, labels?: Int32Array,
  ): { end: number, frontier?: Int32Array } {
    function visit(i: number, j: number, direction: number) {
      if (!open(j)) return
      if (direction >= 4) {
        const row = direction < 6 ? width : -width
        if (!open(i + row) || !open(j - row)) return
      }
      const point = points[i]
      const index = i * directions.length + direction
      if (!edges[index]) {
        // Validate the direction a unit moves when it follows the reverse flood.
        const { x, y } = points[j]
        edges[index] = clear(x, y, point, size) && clearTerrain(x, y, point, size) ? 1 : -1
      }
      if (edges[index] < 0 || (action && !actionStep(points[j], point, goal, action))) return
      if (labels) labels[j] = labels[i]
      next[j] = i
      queue[end++] = j
    }

    // Match the directions array so equal-length paths keep the same tie-break order.
    let head = start
    for (; head < end; head++) {
      // Pause between cells, preserving the exact visit order for the next troop.
      if (source !== undefined && next[source] >= 0) break
      const i = queue[head], col = i % width
      if (next[i + 1] === -1 && col < width - 1) visit(i, i + 1, 0)
      if (next[i - 1] === -1 && col > 0) visit(i, i - 1, 1)
      if (next[i + width] === -1) visit(i, i + width, 2)
      if (next[i - width] === -1) visit(i, i - width, 3)
      if (next[i + width + 1] === -1 && col < width - 1) visit(i, i + width + 1, 4)
      if (next[i + width - 1] === -1 && col > 0) visit(i, i + width - 1, 5)
      if (next[i - width + 1] === -1 && col < width - 1) visit(i, i - width + 1, 6)
      if (next[i - width - 1] === -1 && col > 0) visit(i, i - width - 1, 7)
    }
    return { end, frontier: head < end ? queue.slice(head, end) : undefined }
  }

  function coordinate(delta: number): number {
    return half + Math.max(-half, Math.min(half, Math.round(delta / cell)))
  }

  function firingPoint(point: Point, goal: Point, range: ActionRange): boolean {
    return inRange(point, goal, range) && visible(goal, point.x, point.y)
  }

  function outside(x: number, y: number): boolean {
    return Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) > edge
  }

  // Every ranged stop needs line of sight. Even a point-sized unit must be able to
  // connect the two districts through doors or breaches before a fine search can help.
  const links = new Map<number, number>()
  function separated(x: number, y: number, goal: Point) {
    if (!cityWall || cityWall.cliff) return false
    const from = cityZones(cityWall, x, y, tile)
    const to = cityZones(cityWall, goal.x, goal.y, tile)
    if (from & to) return false
    let reach = links.get(from)
    if (reach === undefined) {
      reach = from
      let previous
      do {
        previous = reach
        for (let i = 0; i < sections.length; i++) {
          const pair = sections[i].zones
          if (pair && (reach & pair) && !solid(i)) reach |= pair
        }
      } while (previous !== reach)
      links.set(from, reach)
    }
    return !(reach & to)
  }

  function routedApproach(
    x: number, y: number, goal: Point, size: number, query: RouteRange, waypoint: Point | undefined, routing: Routing,
  ): Point | undefined {
    const action = query && 'range' in query ? query : undefined
    const range = query && 'range' in query ? query.range : query
    const start = { x, y }
    const step = (point: Point) => (!action || actionStep(start, point, goal, action))
      && routing.clearPath(x, y, point, size) && clearTerrain(x, y, point, size)
    const dx = x - center.x, dy = y - center.y
    const terrainRoute = waypoint && waypoint !== goal && routing.clearPath(x, y, waypoint, size)
    if (!range && terrainRoute) return waypoint
    if (!action && step(goal)) {
      return goal
    } else if (range) {
      const stop = action ? actionPosition(start, goal, range) : attackPosition(start, goal, range)
      if ((stop !== start || action) && !obstruction(level, stop.x, stop.y, size) && step(stop)
        && (action ? firingPoint(stop, goal, range) : visible(goal, stop.x, stop.y))) return stop
    }
    if (range && routing !== guardLanes && separated(x, y, goal)) return undefined
    const exteriorSource = outside(x, y)
    if (range && exteriorSource) {
      const continuation = routing.exterior.reachableApproach(x, y, goal, size, query)
      if (continuation) return continuation
    }
    const source = coordinate(dx) + width * coordinate(dy)
    const field = route(goal, cellOf(goal.x, goal.y), source, size, query, routing)
    let i = source
    let next = field.next
    let exits: ExitRoute | undefined
    if (range && next[i] < 0) {
      if (!exteriorSource) {
        const continuation = routing.exterior.reachableApproach(x, y, goal, size, query)
        if (continuation) return continuation
      } else {
        const entry = entryRoute(field, size, action, routing)(x, y)
        if (entry) return entry
      }
      exits = exitRoute(field, goal, size, query!, routing)
      next = exits.next
      const exit = exits.stops.get(i)
      if (exit && step(exit)) return exit
    }
    if (next[i] < 0 || !step(points[i])) {
      // The nearest reachable neighbor may still be beyond the current frontier.
      resume(field, size, routing)
      let nearest = Infinity
      for (const neighbor of [source, ...directions.map(offset => source + offset)]) {
        const point = points[neighbor]
        if (next[neighbor] < 0 || !point || Math.abs(point.x - points[source].x) > cell || !step(point)) continue
        const squared = (point.x - x) ** 2 + (point.y - y) ** 2
        if (squared >= nearest) continue
        i = neighbor
        nearest = squared
      }
      if (nearest === Infinity) {
        return exteriorSource && !exits ? entryRoute(field, size, action, routing)(x, y) : undefined
      }
    }
    const first = i
    for (let k = 0; k < 3; k++) {
      const point = points[next[i]]
      if (!point || next[i] === i || !step(point)) break
      i = next[i]
    }
    if (next[first] < 0) return undefined
    if (action) {
      const exit = exits?.stops.get(i)
      if (exit && step(exit)) return exit
      if (points[i].x === x && points[i].y === y) return undefined
    }
    return terrainRoute && i === source && next[source] !== source ? waypoint : points[i]
  }

  function reachableApproach(x: number, y: number, goal: Point, size: number, query: RouteRange, waypoint: Point | undefined): Point | undefined {
    return routedApproach(x, y, goal, size, query, waypoint, cityWall && query ? lanes : walls)
  }

  function approach(x: number, y: number, goal: Point, size: number, range: ActionRange | undefined, waypoint: Point): Point {
    const next = reachableApproach(x, y, goal, size, range, waypoint)
    if (next) return next
    if (waypoint !== goal && clearPath(x, y, waypoint, size)) return waypoint
    return points[cellOf(x, y)]
  }

  function mixedApproach(x: number, y: number, goal: Point, size: number, action: ActionRoute) {
    if (separated(x, y, goal)) return undefined
    return routedApproach(x, y, goal, size, action, undefined, lanes) ?? lanes.exterior.reachableApproach(x, y, goal, size, action)
  }

  // Share the long march both toward a moving swarm and back to scattered
  // posts. Switch to the exact goal before reaching the destination cell.
  function guardApproach(x: number, y: number, goal: Point, size: number, query: RouteRange) {
    const side = query ? 120 : 300
    if (level.terrain && (!query || !('range' in query)) && (x - goal.x) ** 2 + (y - goal.y) ** 2 > ((query?.max ?? 0) + side * 1.5) ** 2) {
      const rally = { x: Math.round(goal.x / side) * side, y: Math.round(goal.y / side) * side }
      const band = { min: 0, max: Math.SQRT1_2 * side + 5 }
      const step = guardLanes.exterior.reachableApproach(x, y, rally, size, band)
        ?? routedApproach(x, y, rally, size, band, undefined, guardLanes)
      if (step) return step
    }
    return routedApproach(x, y, goal, size, query, undefined, guardLanes) ?? guardLanes.exterior.reachableApproach(x, y, goal, size, query)
  }

  function cellOf(x: number, y: number) {
    return coordinate(x - center.x) + width * coordinate(y - center.y)
  }

  function interior(ring: Section['ring'], x: number, y: number) {
    if (ring === 'city') return insideCity(cityWall!, x, y, -cityGeometry.thickness / 2 / fortRadius(cityGeometry, 1))
    const geometry = fortGeometry(fort)
    return protectedGround(level, x, y, -geometry.thickness / 2 / fortRadius(geometry, 1))
  }

  type Assault = Field & { labels: Int32Array, stops: Map<number, Point> }
  const assaults = new Map<string, Assault>()
  const passages = new Map<string, Section[]>()

  function offset(w: Section, along: number, across: number) {
    return worldPoint(w, w.x + (w.vertical ? across : along), w.y + (w.vertical ? along : across), w.geometry)
  }

  function openings(ring: Section['ring'], size: number) {
    const key = ring + size
    const cached = passages.get(key)
    if (cached) return cached
    const fits = sections.filter((w, index) => {
      if (w.ring !== ring || solid(index)) return false
      const reach = w.geometry.thickness / 2 + fortRadius(w.geometry, size) + 1
      for (const along of [0, -w.geometry.span / 2, w.geometry.span / 2]) {
        const a = offset(w, along, -reach), b = offset(w, along, reach)
        if (lanes.clearPath(a.x, a.y, b, size) && clearTerrain(a.x, a.y, b, size)) return true
      }
      return false
    })
    passages.set(key, fits)
    return fits
  }

  // Seed the same reverse flood from every viable attack position. Carry its section
  // index with each step so a crowd shares one route, even on a long perimeter.
  function assault(ring: Section['ring'], size: number, power: Extract<Power, { breach: boolean }>, zones?: number) {
    const key = [ring, zones, size, power.profile, power.trigger].join('/')
    const cached = assaults.get(key)
    if (cached) return cached
    const grid = mesh(size, lanes)
    const next = new Int32Array(points.length).fill(-1), labels = new Int32Array(next.length).fill(-1)
    const stops = new Map<number, Point>()
    let end = 0
    function seed(index: number) {
      const wall = sections[index]
      if (wall.ring !== ring || (zones && wall.zones !== zones) || !solid(index) || !resolveDamage(power, targets[index])) return
      const { geometry } = wall
      const reach = geometry.thickness / 2 + fortRadius(geometry, size) + .25
      for (const side of [-1, 1]) {
        for (const along of [0, -9, 9, -15, 15, -geometry.span / 2, geometry.span / 2]) {
          const stop = offset(wall, along, side * reach)
          if (lanes.blocked(stop.x, stop.y, size) || obstruction(level, stop.x, stop.y, size)) continue
          const aim = barriers.aim(index, stop.x, stop.y)
          if (Math.hypot(aim.x - stop.x, aim.y - stop.y) > size + geometry.thickness / 2 + power.trigger) continue
          const source = cellOf(stop.x, stop.y)
          for (const i of [source, ...directions.map(d => source + d)]) {
            if (next[i] !== -1 || !grid.open(i)) continue
            const { x, y } = points[i]
            if (!lanes.clearPath(x, y, stop, size) || !clearTerrain(x, y, stop, size)) continue
            labels[i] = index
            next[i] = i
            stops.set(i, stop)
            queue[end++] = i
          }
        }
      }
    }
    for (const i of barriers.gates) seed(i)
    // Favor the weaker gate on its immediate approaches, leaving dry flanks attackable.
    for (let i = 0; i < end; i++) {
      const source = queue[i], stop = stops.get(source)!
      const { x, y } = points[source]
      if ((x - stop.x) ** 2 + (y - stop.y) ** 2 > 18 ** 2) continue
      for (const d of directions) {
        const neighbor = source + d
        if (next[neighbor] !== -1 || !grid.open(neighbor)) continue
        const p = points[neighbor]
        if (!lanes.clearPath(p.x, p.y, stop, size) || !clearTerrain(p.x, p.y, stop, size)) continue
        next[neighbor] = source
        labels[neighbor] = labels[source]
        stops.set(neighbor, stop)
        queue[end++] = neighbor
      }
    }
    for (const [i, wall] of sections.entries()) if (!wall.gate) seed(i)
    const result = { next, labels, stops, goal: center, grid, frontier: queue.slice(0, end) }
    assaults.set(key, result)
    return result
  }

  function sourceCell(flow: Assault, x: number, y: number, size: number) {
    const source = cellOf(x, y)
    if (flow.next[source] < 0) resume(flow, size, lanes, source)
    if (flow.next[source] >= 0) return source
    for (const d of directions) {
      const i = source + d
      if (flow.next[i] >= 0 && lanes.clearPath(x, y, points[i], size) && clearTerrain(x, y, points[i], size)) return i
    }
    return -1
  }

  function nextBorder(city: CityWall, from: number, to: number, reach: number, x: number, y: number) {
    // Each fortified yard has exactly one neighbor, the countryside.
    if ((from & outworkMask) && !(reach & openCountry)) return openCountry | from
    if ((to & outworkMask) && (reach & openCountry)) return openCountry | to
    const start = from & outworkMask ? openCountry : from
    const goal = to & outworkMask ? openCountry : to
    const cityReach = reach & ~outworkMask
    if (city.bastion) {
      // Nested districts use consecutive bits from the countryside to the keep.
      const near = start < goal ? 1 << (31 - Math.clz32(cityReach)) : cityReach & -cityReach
      return near | (start < goal ? near << 1 : near >> 1)
    }
    if (city.ward && (start | goal) === (openCountry | core)) {
      const flank = city.ward.split && fortPoint(city.center, x, y, cityGeometry).y > city.center.y ? south : north
      return cityReach & (north | south) ? goal | (cityReach & flank ? flank : cityReach & (north | south)) : start | flank
    }
    return start | goal
  }

  const border: Border = (x, y, size, power, pair) => {
    const flow = assault('city', size, power, pair)
    const i = sourceCell(flow, x, y, size)
    if (i >= 0) return flow.labels[i]
    if (outside(x, y) && entryRoute(flow, size, undefined, lanes)(x, y)) return flow.labels[flow.stops.keys().next().value!]
    return -1
  }

  function sectionAhead(x: number, y: number, goal: Point, size: number, power: Power, local?: (zone: number) => { border: Border }) {
    if (!canBreach(power)) return -1
    for (const ring of ['city', 'keep'] as const) {
      if (ring === 'city' && (cityWall?.ward || cityWall?.outwork)) {
        const from = districtAt(cityWall, x, y), to = districtAt(cityWall, goal.x, goal.y)
        if (from === to) continue
        // The brush needs a breach, but troops need a gap wide enough for their bodies.
        const gaps = openings(ring, size)
        let reach = from, previous
        do {
          previous = reach
          for (const w of gaps) if (reach & w.zones!) reach |= w.zones!
        } while (reach !== previous)
        if (reach & to) continue
        const pair = nextBorder(cityWall, from, to, reach, x, y)
        const attack = local ? local(pair & outworkMask).border : border
        const index = attack(x, y, size, power, pair)
        if (index >= 0) return index
        continue
      }
      if (!(ring === 'city' ? cityWall : fort) || interior(ring, x, y) === interior(ring, goal.x, goal.y)) continue
      const gaps = openings(ring, size)
      // Use a nearby breach. Troops already at a distant gate or dry flank can still break it.
      if (gaps.length && (!barriers.breached[ring] || gaps.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= 72 ** 2))) continue
      const flow = assault(ring, size, power)
      const i = sourceCell(flow, x, y, size)
      if (gaps.length && !flow.stops.has(i)) continue
      if (i >= 0) return flow.labels[i]
      // An obstructed edge can force a detour before the local mesh picks a section.
      if (outside(x, y) && entryRoute(flow, size, undefined, lanes)(x, y)) return flow.labels[flow.stops.keys().next().value!]
    }
    return -1
  }

  function wallApproach(index: number, x: number, y: number, size: number, power: Power) {
    if (!canBreach(power)) return
    const flow = assault(sections[index].ring, size, power, cityWall?.ward || cityWall?.outwork ? sections[index].zones : undefined)
    let i = sourceCell(flow, x, y, size)
    const step = (p: Point) => lanes.clearPath(x, y, p, size) && clearTerrain(x, y, p, size)
    if (outside(x, y) && (i < 0 || !step(points[i]))) return entryRoute(flow, size, undefined, lanes)(x, y)
    if (i < 0) return
    for (let k = 0; k < 4; k++) {
      const stop = flow.stops.get(i)
      if (stop && step(stop)) return stop
      const next = flow.next[i]
      if (next === i || !step(points[next])) break
      i = next
    }
    return points[i]
  }

  // Routes can change everywhere, but only nearby cells and steps need a fresh check.
  function refresh(routing: Routing, site: Point, buildingRadius?: number) {
    for (const [size, field] of routing.fields) {
      field.routes.clear()
      const reach = (buildingRadius === undefined ? wallReach(size) : buildingRadius + size) + cell
      const left = coordinate(site.x - center.x - reach), right = coordinate(site.x - center.x + reach)
      const top = coordinate(site.y - center.y - reach), bottom = coordinate(site.y - center.y + reach)
      for (let row = top; row <= bottom; row++) {
        const first = row * width + left, end = row * width + right + 1
        field.edges.fill(0, first * directions.length, end * directions.length)
        for (let i = first; i < end; i++) {
          // Demolition only opens cells. A gate can also close an existing path.
          if (buildingRadius === undefined || field.terrain[i] === 0) field.terrain[i] = -1
        }
      }
    }
  }

  function demolish(site: Point, radius: number) {
    refresh(lanes, site, radius)
    refresh(guardLanes, site, radius)
    if (!yard) refreshTerrain(guardLanes.exterior, site, radius)
    assaults.clear()
    passages.clear()
  }

  function invalidate(section?: Point) {
    links.clear()
    for (const routing of [walls, lanes, guardLanes]) {
      if (section) refresh(routing, section)
      else routing.fields.clear()
    }
    assaults.clear()
    passages.clear()
    if (!yard) {
      refreshTerrain(exterior, section, 32)
      refreshTerrain(guardLanes.exterior, section, 32)
    }
  }

  return { border, sectionAhead, wallApproach, approach, mixedApproach, guardApproach, demolish, invalidate }
}
