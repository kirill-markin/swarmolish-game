import { crossesWater, extent, moatGeometry, overlaps, overlapsWater, span, thickness, type Fort } from '../fort.ts'
import { obstruction } from '../terrain.ts'
import type { Level, Point } from '../world.ts'
import { attackPosition, inRange, type ActionRange, type navigation } from './navigation.ts'

// Align wall ends to the grid. A legal infantry center rounds outside the inflated wall.
const cell = 6
const half = (extent + 2 * span) / cell
const width = 2 * half + 1
const edge = half * cell
const directions = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]

type ExitRoute = { next: Int32Array, stops: ReadonlyMap<number, Point> }
type Field = { next: Int32Array, goal: Point, edges: Int8Array, exitRoute?: ExitRoute }

export function createSiege(
  fort: Fort, center: Point, level: Level,
  terrain: Pick<ReturnType<typeof navigation>, 'clear' | 'routesAround'>, onGeometryChange: () => void,
) {
  const { clear: clearTerrain } = terrain
  const exterior = terrain.routesAround({ blocked, clear: clearPath, visible })
  const hp = fort.walls.map(() => fort.maxHp)
  const moat = moatGeometry(fort, center)
  const queue = new Int32Array(width * width)
  const fields = new Map<number, { terrain: Int32Array, edges: Int8Array, routes: Map<string, Field> }>()
  const points = Array.from(queue, (_, i) => ({
    x: center.x + (i % width - half) * cell,
    y: center.y + (Math.floor(i / width) - half) * cell,
  }))

  function blocked(x: number, y: number, size: number): boolean {
    if (moat && overlapsWater(moat, x, y, size)) return true
    const distance = Math.max(Math.abs(x - center.x), Math.abs(y - center.y))
    if (Math.abs(distance - extent) >= thickness / 2 + size) return false
    for (let i = 0; i < hp.length; i++) {
      if (hp[i] && overlaps(fort.walls[i], x, y, size)) return true
    }
    return false
  }

  function sectionAhead(x: number, y: number, size: number): number {
    const dx = x - center.x, dy = y - center.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < extent) return -1
    const vertical = Math.abs(dx) > Math.abs(dy)
    const face = vertical ? center.x + Math.sign(dx) * extent : center.y + Math.sign(dy) * extent
    const along = Math.max(-extent, Math.min(extent, vertical ? dy : dx)) + (vertical ? center.y : center.x)
    if (moat && crossesWater(moat, x, y, vertical ? face : along, vertical ? along : face, size)) return -1
    const openings = []
    if (!vertical && face === fort.gate.y) openings.push(fort.gate.x)
    let section = -1
    let nearest = Infinity
    for (let i = 0; i < hp.length; i++) {
      const wall = fort.walls[i]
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
      const left = start - span / 2 + size, right = end + span / 2 - size
      if (left > right || along <= start - span || along >= end + span) continue
      const passage = Math.max(left, Math.min(right, along))
      if (!blocked(vertical ? face : passage, vertical ? passage : face, size)) return -1
    }
    return section
  }

  function route(goal: Point, destination: number, source: number, size: number, range: ActionRange | undefined): Field {
    let field = fields.get(size)
    if (!field) {
      field = {
        terrain: Int32Array.from(points, ({ x, y }) => blocked(x, y, size) || obstruction(level, x, y, size) ? -2 : -1),
        edges: new Int8Array(points.length * directions.length),
        routes: new Map(),
      }
      fields.set(size, field)
    }
    const key = range ? `${destination}/${range.min}/${range.max}` : goal === center ? 'courtyard' : String(destination)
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
          if (next[i] === -1 && firingPoint(points[i], goal, range)) {
            next[i] = i
            queue[end++] = i
          }
        }
      }
    } else if (goal === center) {
      for (let i = 0; i < next.length; i++) {
        const { x, y } = points[i]
        if (next[i] === -1 && Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) <= extent - span) {
          next[i] = i
          queue[end++] = i
        }
      }
    } else if (next[destination] === -1) {
      next[destination] = destination
      queue[end++] = destination
    }
    flood(next, field.edges, size, 0, end)
    if (!field.routes.has(key) && field.routes.size === 32) field.routes.delete(field.routes.keys().next().value!)
    const result = { next, goal: { ...goal }, edges: field.edges }
    field.routes.set(key, result)
    return result
  }

  function exitRoute(field: Field, goal: Point, size: number, range: ActionRange): ExitRoute {
    if (field.exitRoute) return field.exitRoute
    const next = field.next.slice()
    const stops = new Map<number, Point>()
    const dx = goal.x - center.x, dy = goal.y - center.y
    let end = 0

    function seedExit(i: number): void {
      if (next[i] !== -1) return
      const { x, y } = points[i]
      const waypoint = exterior.reachableApproach(x, y, goal, size, range)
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
    end = flood(next, field.edges, size, 0, end)
    const filled = end
    for (let i = 0; i < width; i++) {
      if (dy >= -edge) seedExit(i)
      if (dy <= edge) seedExit(next.length - width + i)
      if (dx >= -edge) seedExit(i * width)
      if (dx <= edge) seedExit(i * width + width - 1)
    }
    flood(next, field.edges, size, filled, end)
    field.exitRoute = { next, stops }
    return field.exitRoute
  }

  function flood(next: Int32Array, edges: Int8Array, size: number, start: number, end: number): number {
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
          edges[index] = clearPath(x, y, point, size) && clearTerrain(x, y, point, size) ? 1 : -1
        }
        if (edges[index] < 0) continue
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
    const acrossLimit = thickness / 2 + size, alongLimit = span / 2 + size
    for (let i = 0; i < hp.length; i++) {
      if (!hp[i]) continue
      const wall = fort.walls[i]
      const across = wall.vertical ? x - wall.x : y - wall.y
      const toAcross = wall.vertical ? goal.x - wall.x : goal.y - wall.y
      if (Math.min(across, toAcross) >= acrossLimit || Math.max(across, toAcross) <= -acrossLimit) continue
      const delta = toAcross - across
      const enter = delta ? Math.max(0, ((delta > 0 ? -acrossLimit : acrossLimit) - across) / delta) : 0
      const exit = delta ? Math.min(1, ((delta > 0 ? acrossLimit : -acrossLimit) - across) / delta) : 1
      const along = wall.vertical ? y - wall.y : x - wall.x
      const shift = wall.vertical ? goal.y - y : goal.x - x
      const first = along + enter * shift, last = along + exit * shift
      if (Math.min(first, last) < alongLimit && Math.max(first, last) > -alongLimit) return false
    }
    return true
  }

  function outside(x: number, y: number): boolean {
    return Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) > edge
  }

  function approach(x: number, y: number, goal: Point, size: number, range: ActionRange | undefined, waypoint: Point): Point {
    const dx = x - center.x, dy = y - center.y
    const terrainRoute = waypoint !== goal && clearPath(x, y, waypoint, size)
    if (!range && terrainRoute) return waypoint
    if (goal === center && !range) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < extent - thickness / 2 - size) return center
    } else if (clearPath(x, y, goal, size) && clearTerrain(x, y, goal, size)) {
      return goal
    } else if (range) {
      const start = { x, y }
      const stop = attackPosition(start, goal, range)
      if (stop !== start && !obstruction(level, stop.x, stop.y, size) && clearTerrain(x, y, stop, size)
        && clearPath(x, y, stop, size) && visible(goal, stop.x, stop.y)) return stop
    }
    const exteriorSource = outside(x, y)
    if (range && exteriorSource) {
      const continuation = exterior.reachableApproach(x, y, goal, size, range)
      if (continuation) return continuation
    }
    const source = coordinate(dx) + width * coordinate(dy)
    const field = route(goal, coordinate(goal.x - center.x) + width * coordinate(goal.y - center.y), source, size, range)
    let i = source
    let next = field.next
    if (range && next[i] < 0) {
      if (!exteriorSource) {
        const continuation = exterior.reachableApproach(x, y, goal, size, range)
        if (continuation) return continuation
      }
      const exits = exitRoute(field, goal, size, range)
      next = exits.next
      const exit = exits.stops.get(i)
      if (exit && clearPath(x, y, exit, size) && clearTerrain(x, y, exit, size)) return exit
    }
    for (let k = 0; k < 3; k++) {
      const point = points[next[i]]
      if (!point || next[i] === i || !clearPath(x, y, point, size) || !clearTerrain(x, y, point, size)) break
      i = next[i]
    }
    return terrainRoute && i === source && next[source] !== source ? waypoint : points[i]
  }

  function invalidate(): void {
    fields.clear()
    exterior.invalidate()
    onGeometryChange()
  }

  function collapse(): void {
    hp.fill(0)
    invalidate()
  }

  function visible(from: Point, x: number, y: number): boolean {
    for (let i = 0; i < hp.length; i++) {
      if (!hp[i]) continue
      const w = fort.walls[i]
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
      const wall = fort.walls[index]
      fort.walls.forEach((neighbor, i) => {
        if (hp[i] && wall.vertical === neighbor.vertical && Math.abs(wall.x - neighbor.x) + Math.abs(wall.y - neighbor.y) === span) {
          onSapped(neighbor, hp[i])
          hp[i] = 0
        }
      })
    }
    invalidate()
  }

  return { hp, moat, blocked, clearPath, sectionAhead, approach, damage, collapse, visible }
}
