import { fortPoint, worldPoint, fortRadius, crossesWall, crossesWater, fortGeometry, moatGeometry, overlaps, overlapsWater, type Fort } from '../fort.ts'
import { obstruction } from '../terrain.ts'
import type { Level, Point } from '../world.ts'
import { actionPosition, actionRouteKey, actionStep, attackPosition, inRange, withinPost, type ActionRange, type ActionRoute, type RouteRange, type navigation } from './navigation.ts'

type ExitRoute = { next: Int32Array, stops: ReadonlyMap<number, Point> }
type Field = {
  next: Int32Array
  goal: Point
  edges: Int8Array
  exitRoute?: ExitRoute
  entryRoute?: (x: number, y: number) => Point | undefined
}
type Routing = {
  fields: Map<number, { terrain: Int32Array, edges: Int8Array, routes: Map<string, Field> }>
  blocked: (x: number, y: number, size: number) => boolean
  clearPath: (x: number, y: number, goal: Point, size: number) => boolean
  exterior: ReturnType<ReturnType<typeof navigation>['routesAround']>
}

export function createSiege(
  fort: Fort, center: Point, level: Level,
  terrain: Pick<ReturnType<typeof navigation>, 'clear' | 'routesAround'>, onGeometryChange: () => void,
) {
  const geometry = fortGeometry(fort)
  const { extent, span, thickness } = geometry
  const local = (x: number, y: number) => fortPoint(center, x, y, geometry)
  const sections = fort.walls.map(({ x, y, vertical }) => ({ ...local(x, y), vertical }))
  const gate = local(fort.gate.x, fort.gate.y)
  function distance(x: number, y: number) {
    const p = local(x, y)
    return Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y))
  }
  // Align wall ends to the grid. A legal infantry center rounds outside the inflated wall.
  const cell = 6
  const half = Math.ceil(((geometry.diagonal ? extent * 4 / 3 : extent) + 2 * span) / cell)
  const width = 2 * half + 1
  const edge = half * cell
  const directions = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]
  const { clear: clearTerrain } = terrain
  const exterior = terrain.routesAround({ blocked, clear: clearPath, visible })
  const hp = fort.walls.map(() => fort.maxHp)
  const moat = moatGeometry(fort, center)
  const queue = new Int32Array(width * width)
  const walls: Routing = { fields: new Map(), blocked, clearPath, exterior }
  const points = Array.from(queue, (_, i) => ({
    x: center.x + (i % width - half) * cell,
    y: center.y + (Math.floor(i / width) - half) * cell,
  }))

  function blocked(x: number, y: number, size: number): boolean {
    if (moat && overlapsWater(moat, x, y, size)) return true
    if (Math.abs(distance(x, y) - extent) >= thickness / 2 + fortRadius(geometry, size)) return false
    for (let i = 0; i < hp.length; i++) {
      if (hp[i] && overlaps(fort.walls[i], x, y, size, geometry)) return true
    }
    return false
  }

  function sectionAhead(x: number, y: number, size: number): number {
    const p = local(x, y)
    const dx = p.x - center.x, dy = p.y - center.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < extent) return -1
    const vertical = Math.abs(dx) > Math.abs(dy)
    const face = vertical ? center.x + Math.sign(dx) * extent : center.y + Math.sign(dy) * extent
    const along = Math.max(-extent, Math.min(extent, vertical ? dy : dx)) + (vertical ? center.y : center.x)
    const onFace = (value: number) => worldPoint(center, vertical ? face : value, vertical ? value : face, geometry)
    const target = onFace(along)
    if (moat && crossesWater(moat, x, y, target.x, target.y, size)) return -1
    const openings = []
    if (face === (vertical ? gate.x : gate.y)) openings.push(vertical ? gate.y : gate.x)
    let section = -1
    let nearest = Infinity
    for (let i = 0; i < hp.length; i++) {
      const wall = sections[i]
      if (wall.vertical !== vertical || (vertical ? wall.x : wall.y) !== face) continue
      const position = vertical ? wall.y : wall.x
      const offset = Math.abs(along - position)
      if (!hp[i]) openings.push(position)
      else if (offset < nearest) {
        nearest = offset
        section = i
      }
    }
    openings.sort((a, b) => a - b)
    for (let i = 0; i < openings.length; i++) {
      const start = openings[i]
      while (openings[i + 1] === openings[i] + span) i++
      const end = openings[i]
      const left = start - span / 2 + fortRadius(geometry, size), right = end + span / 2 - fortRadius(geometry, size)
      if (left > right || along <= start - span || along >= end + span) continue
      const passage = Math.max(left, Math.min(right, along))
      const exit = onFace(passage)
      if (!blocked(exit.x, exit.y, size)) return -1
    }
    return section
  }

  function route(goal: Point, destination: number, source: number, size: number, query: RouteRange, routing: Routing): Field {
    const action = query && 'range' in query ? query : undefined
    const range = query && 'range' in query ? query.range : query
    let field = routing.fields.get(size)
    if (!field) {
      field = {
        terrain: Int32Array.from(points, ({ x, y }) => routing.blocked(x, y, size) || obstruction(level, x, y, size) ? -2 : -1),
        edges: new Int8Array(points.length * directions.length),
        routes: new Map(),
      }
      routing.fields.set(size, field)
    }
    const key = action ? actionRouteKey(goal, action)
      : range ? `${destination}/${range.min}/${range.max}` : goal === center ? 'courtyard' : String(destination)
    const cached = field.routes.get(key)
    if (cached && (!range || (cached.goal.x === goal.x && cached.goal.y === goal.y)
      || (!cached.exitRoute && cached.next[source] >= 0 && (cached.next[source] !== source || firingPoint(points[source], goal, range))))) return cached
    const dx = goal.x - center.x, dy = goal.y - center.y
    const outsideX = Math.max(0, Math.abs(dx) - edge)
    const outsideY = Math.max(0, Math.abs(dy) - edge)
    const next = field.terrain.slice()
    let end = 0
    if (range) {
      if (outsideX ** 2 + outsideY ** 2 <= range.max ** 2) {
        for (let i = 0; i < next.length; i++) {
          if (next[i] === -1 && firingPoint(points[i], goal, range)
            && (!action?.post || withinPost(action.post, action.post.home, points[i].x, points[i].y))) {
            next[i] = i
            queue[end++] = i
          }
        }
      }
    } else if (goal === center) {
      for (let i = 0; i < next.length; i++) {
        const { x, y } = points[i]
        if (next[i] === -1 && distance(x, y) <= extent - span) {
          next[i] = i
          queue[end++] = i
        }
      }
    } else if (next[destination] === -1) {
      next[destination] = destination
      queue[end++] = destination
    }
    flood(next, field.edges, size, 0, end, goal, action, routing.clearPath)
    if (!field.routes.has(key) && field.routes.size === 32) field.routes.delete(field.routes.keys().next().value!)
    const result = { next, goal: { ...goal }, edges: field.edges }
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
      if (next[i] !== -1) return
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
    end = flood(next, field.edges, size, 0, end, goal, action, routing.clearPath)
    const filled = end
    for (let i = 0; i < width; i++) {
      if (dy >= -edge) seedExit(i)
      if (dy <= edge) seedExit(next.length - width + i)
      if (dx >= -edge) seedExit(i * width)
      if (dx <= edge) seedExit(i * width + width - 1)
    }
    flood(next, field.edges, size, filled, end, goal, action, routing.clearPath)
    field.exitRoute = { next, stops }
    return field.exitRoute
  }

  function entryRoute(field: Field, size: number, action: ActionRoute, routing: Routing) {
    if (!field.entryRoute) {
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
      field.entryRoute = routing.exterior.routeToEntries(entries, ({ x, y }) => outside(x, y), size, field.goal, action)
    }
    return field.entryRoute
  }

  function flood(
    next: Int32Array, edges: Int8Array, size: number, start: number, end: number, goal: Point, action: ActionRoute | undefined,
    clear: Routing['clearPath'],
  ): number {
    for (let head = start; head < end; head++) {
      const i = queue[head]
      const point = points[i]
      for (let direction = 0; direction < directions.length; direction++) {
        const step = directions[direction]
        const j = i + step
        if (next[j] !== -1 || Math.abs(points[j].x - point.x) > cell) continue
        const row = Math.round(step / width) * width
        if (next[i + row] === -2 || next[j - row] === -2) continue
        const index = i * directions.length + direction
        if (!edges[index]) {
          // Validate the direction a unit moves when it follows the reverse flood.
          const { x, y } = points[j]
          edges[index] = clear(x, y, point, size) && clearTerrain(x, y, point, size) ? 1 : -1
        }
        if (edges[index] < 0 || (action && !actionStep(points[j], point, goal, action))) continue
        next[j] = i
        queue[end++] = j
      }
    }
    return end
  }

  function coordinate(delta: number): number {
    return half + Math.max(-half, Math.min(half, Math.round(delta / cell)))
  }

  function firingPoint(point: Point, goal: Point, range: ActionRange): boolean {
    return inRange(point, goal, range) && visible(goal, point.x, point.y)
  }

  function clearPath(x: number, y: number, goal: Point, size: number): boolean {
    if (moat && crossesWater(moat, x, y, goal.x, goal.y, size)) return false
    const start = { x, y }
    return !fort.walls.some((wall, i) => hp[i] && crossesWall(wall, start, goal, size, geometry))
  }

  function outside(x: number, y: number): boolean {
    return Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) > edge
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
    if (goal === center && !range) {
      if (distance(x, y) < extent - thickness / 2 - fortRadius(geometry, size)) return center
    } else if (!action && step(goal)) {
      return goal
    } else if (range) {
      const stop = action ? actionPosition(start, goal, range) : attackPosition(start, goal, range)
      if ((stop !== start || action) && !obstruction(level, stop.x, stop.y, size) && step(stop)
        && (action ? firingPoint(stop, goal, range) : visible(goal, stop.x, stop.y))) return stop
    }
    const exteriorSource = outside(x, y)
    if (range && exteriorSource) {
      const continuation = routing.exterior.reachableApproach(x, y, goal, size, query)
      if (continuation) return continuation
    }
    const source = coordinate(dx) + width * coordinate(dy)
    const field = route(goal, coordinate(goal.x - center.x) + width * coordinate(goal.y - center.y), source, size, query, routing)
    let i = source
    let next = field.next
    let exits: ExitRoute | undefined
    if (range && next[i] < 0) {
      if (!exteriorSource) {
        const continuation = routing.exterior.reachableApproach(x, y, goal, size, query)
        if (continuation) return continuation
      } else if (action) {
        const entry = entryRoute(field, size, action, routing)(x, y)
        if (entry) return entry
      }
      exits = exitRoute(field, goal, size, query!, routing)
      next = exits.next
      const exit = exits.stops.get(i)
      if (exit && step(exit)) return exit
    }
    if (action && (next[i] < 0 || !step(points[i]))) {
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
    return routedApproach(x, y, goal, size, query, waypoint, walls)
  }

  function approach(x: number, y: number, goal: Point, size: number, range: ActionRange | undefined, waypoint: Point): Point {
    const next = reachableApproach(x, y, goal, size, range, waypoint)
    if (next) return next
    if (waypoint !== goal && clearPath(x, y, waypoint, size)) return waypoint
    return points[coordinate(x - center.x) + width * coordinate(y - center.y)]
  }

  function routesAround(clearSites: Routing['clearPath'], exterior: Routing['exterior']) {
    const routing: Routing = {
      fields: new Map(), exterior,
      blocked: (x, y, size) => blocked(x, y, size) || !clearSites(x, y, { x, y }, size),
      clearPath: (x, y, goal, size) => clearPath(x, y, goal, size) && clearSites(x, y, goal, size),
    }
    return {
      reachableApproach: (x: number, y: number, goal: Point, size: number, action: ActionRoute) =>
        routedApproach(x, y, goal, size, action, undefined, routing) ?? exterior.reachableApproach(x, y, goal, size, action),
      invalidate: () => routing.fields.clear(),
    }
  }

  function invalidate(): void {
    walls.fields.clear()
    exterior.invalidate()
    onGeometryChange()
  }

  function collapse(): void {
    hp.fill(0)
    invalidate()
  }

  function visible(from: Point, x: number, y: number): boolean {
    from = local(from.x, from.y)
    const end = local(x, y)
    x = end.x
    y = end.y
    for (let i = 0; i < hp.length; i++) {
      if (!hp[i]) continue
      const w = sections[i]
      const t = w.vertical ? (w.x - from.x) / (x - from.x) : (w.y - from.y) / (y - from.y)
      if (t >= 0 && t <= 1) {
        const offset = w.vertical ? from.y + t * (y - from.y) - w.y : from.x + t * (x - from.x) - w.x
        if (Math.abs(offset) <= span / 2) return false
      }
    }
    return true
  }

  function damage(index: number, amount: number, onSapped: (wall: Point, life: number) => void): void {
    hp[index] = Math.max(0, hp[index] - amount)
    if (hp[index]) return
    if (level.abilities?.has('sappers')) {
      const wall = sections[index]
      sections.forEach((neighbor, i) => {
        if (hp[i] && wall.vertical === neighbor.vertical && Math.abs(wall.x - neighbor.x) + Math.abs(wall.y - neighbor.y) === span) {
          onSapped(fort.walls[i], hp[i])
          hp[i] = 0
        }
      })
    }
    invalidate()
  }

  return { hp, moat, blocked, clearPath, sectionAhead, approach, reachableApproach, routesAround, damage, collapse, visible }
}
