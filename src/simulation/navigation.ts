import { ground } from '../content/ground.ts'
import { bothElevations, cellAt, center, elevations, pathWidth, roadDistances, routes, tile, trailDistances, trailWidth, obstruction } from '../terrain.ts'
import { radius, type Level, type Point } from '../world.ts'

export type ActionRange = Readonly<{ min: number, max: number }>

export function inRange(from: Point, goal: Point, { min, max }: ActionRange): boolean {
  const squared = (from.x - goal.x) ** 2 + (from.y - goal.y) ** 2
  return squared >= min ** 2 && squared <= max ** 2
}

export function attackPosition(from: Point, goal: Point, { min, max }: ActionRange): Point {
  const dx = from.x - goal.x, dy = from.y - goal.y
  const distance = Math.hypot(dx, dy)
  if (distance <= max) return from
  const edge = (max - Math.min(0.01, (max - min) / 2)) / distance
  return { x: goal.x + dx * edge, y: goal.y + dy * edge }
}

export function retreatAxis(from: number, to: number, min: number, max: number): number {
  return (to < min && to < from) || (to > max && to > from) ? from : to
}

type Field = { next: Int32Array, stops: ReadonlyMap<number, Point>, goal: Point }

type LandingPoints = { firing: Point[], dry: Point[] }
type LandingBand = LandingPoints & { nearby: Map<string, LandingPoints> }
export type Landing = Readonly<{ point: Point, firing: boolean }>

const landingStep = tile / 2
// A retained point, seven direct candidates and two twelve-point grid batches fit in 32 occupancy checks.
const directNearbyChecks = 2
const nearbyChecks = 8
const rotatingChecks = 4

function openLanding(points: readonly Point[], nearby: readonly Point[], tick: number, free: (x: number, y: number) => boolean): Point | undefined {
  const close = nearby.find(({ x, y }) => free(x, y))
  if (close || points.length <= nearby.length) return close
  // Rotate through the rest so a crowded approach cannot hide an open landing indefinitely.
  const start = (tick * rotatingChecks) % points.length
  for (let i = 0; i < rotatingChecks; i++) {
    const point = points[(start + i) % points.length]
    if (!nearby.includes(point) && free(point.x, point.y)) return point
  }
  return undefined
}

type SegmentClear = (x: number, y: number, goal: Point, size: number) => boolean
type RouteGeometry = Readonly<{
  clear: SegmentClear
  blocked: (x: number, y: number, size: number) => boolean
  visible: (goal: Point, x: number, y: number) => boolean
}>

function terrainRoutes(level: Level, points: readonly Point[] | undefined, clearTerrain: SegmentClear, geometry: RouteGeometry | undefined) {
  const { width, height, terrain } = level
  const cols = width / tile
  const fields = new Map<number, Map<string, Field>>()
  const footprints = new Map<number, NonNullable<Level['terrain']>['cells']>()
  const clear: SegmentClear = geometry
    ? (x, y, goal, size) => geometry.clear(x, y, goal, size) && clearTerrain(x, y, goal, size)
    : clearTerrain

  function firing(point: Point, goal: Point, range: ActionRange): boolean {
    return inRange(point, goal, range) && (!geometry || geometry.visible(goal, point.x, point.y))
  }

  function nearbyCells(i: number): number[] {
    const col = i % cols, row = Math.floor(i / cols)
    const nearby: number[] = []
    for (let y = Math.max(0, row - 1); y <= row + 1 && y < height / tile; y++) {
      for (let x = Math.max(0, col - 1); x <= col + 1 && x < cols; x++) nearby.push(y * cols + x)
    }
    return nearby
  }

  function reachableApproach(
    x: number, y: number, goal: Point, size: number, range: ActionRange | undefined,
  ): Point | undefined {
    if (clear(x, y, goal, size)) return goal
    if (!terrain || !points) return undefined
    const start = { x, y }
    if (range) {
      const stop = attackPosition(start, goal, range)
      if (stop !== start && clear(x, y, stop, size) && (!geometry || geometry.visible(goal, stop.x, stop.y))) return stop
    }
    let cells = footprints.get(size)
    if (!cells) {
      cells = size <= radius && !geometry ? terrain.cells : terrain.cells.map((cell, i) => {
        const { x, y } = points[i]
        return obstruction(level, x, y, size) || geometry?.blocked(x, y, size) ? ground.mountain : cell
      })
      footprints.set(size, cells)
    }
    let routesByGoal = fields.get(size)
    if (!routesByGoal) {
      routesByGoal = new Map()
      fields.set(size, routesByGoal)
    }
    const destination = cellAt(level, goal.x, goal.y)
    const source = cellAt(level, x, y)
    const key = range ? `${destination}/${range.min}/${range.max}`
      : geometry ? `${goal.x}/${goal.y}` : String(destination)
    let field = routesByGoal.get(key)
    const stop = field?.stops.get(source)
    if (!field || (range && (field.goal.x !== goal.x || field.goal.y !== goal.y)
      && (field.next[source] < 0 || (stop && !firing(stop, goal, range))))) {
      const stops = new Map<number, Point>()
      if (range) {
        const extent = range.max + Math.SQRT1_2 * tile
        const left = Math.max(0, Math.floor((goal.x - extent + width / 2) / tile))
        const right = Math.min(cols - 1, Math.floor((goal.x + extent + width / 2) / tile))
        const top = Math.max(0, Math.floor((goal.y - extent + height / 2) / tile))
        const bottom = Math.min(height / tile - 1, Math.floor((goal.y + extent + height / 2) / tile))
        for (let row = top; row <= bottom; row++) {
          for (let col = left; col <= right; col++) {
            const i = row * cols + col
            const p = points[i]
            if (!elevations(cells[i]) || (p.x - goal.x) ** 2 + (p.y - goal.y) ** 2 > extent ** 2) continue
            const stop = attackPosition(p, goal, range)
            if (firing(stop, goal, range) && clear(p.x, p.y, stop, size)) stops.set(i, stop)
          }
        }
      } else if (geometry) {
        for (const i of nearbyCells(destination)) {
          const p = points[i]
          if (elevations(cells[i]) && clear(p.x, p.y, goal, size)) stops.set(i, goal)
        }
      }
      field = { next: routes(cols, cells, range || geometry ? [...stops.keys()] : destination), stops, goal: { ...goal } }
      if (!routesByGoal.has(key) && routesByGoal.size === 32) routesByGoal.delete(routesByGoal.keys().next().value!)
      routesByGoal.set(key, field)
    }
    let i = source
    if (field.next[i] < 0) {
      if (!geometry) return undefined
      // A walkable position can share a tile with a blocked center.
      let nearest = Infinity
      for (const neighbor of nearbyCells(source)) {
        const p = points[neighbor]
        const distance = (x - p.x) ** 2 + (y - p.y) ** 2
        if (field.next[neighbor] < 0 || distance >= nearest || !clear(x, y, p, size)) continue
        i = neighbor
        nearest = distance
      }
      if (field.next[i] < 0) return undefined
    }
    for (let step = 0; step < 5; step++) {
      const next = field.next[i]
      if (next < 0 || next === i || !clear(x, y, points[next], size)) break
      i = next
    }
    const end = field.stops.get(i)
    if (end && clear(x, y, end, size) && (!geometry || !range || firing(end, goal, range))) return end
    const waypoint = points[i]
    return !geometry || clear(x, y, waypoint, size) ? waypoint : undefined
  }

  function invalidate(): void {
    fields.clear()
    footprints.clear()
  }

  return { reachableApproach, invalidate }
}

export function navigation(
  level: Level, ground: (x: number, y: number, size: number) => boolean, visible: (goal: Point, x: number, y: number) => boolean,
) {
  const { width, height, terrain } = level
  const road = terrain && trailDistances(level)
  const paths = terrain?.paths?.length ? roadDistances(terrain.paths, width, height, pathWidth) : undefined
  const points = terrain?.cells.map((_, i) => center(level, i))
  const cols = width / tile
  const { reachableApproach } = terrainRoutes(level, points, clear, undefined)
  const landingCols = Math.floor(width / landingStep) + 1
  const landingRows = Math.floor(height / landingStep) + 1
  const landingGround = new Map<number, Int8Array>()
  const landingBands = new Map<string, LandingBand>()

  function pace(x: number, y: number): number {
    return (road && road(x, y) <= trailWidth) || (paths && paths(x, y) <= pathWidth) ? 1.4 : 1
  }

  // Sweep the footprint through each row touched by the segment, including corners.
  function clear(x: number, y: number, p: Point, radius: number): boolean {
    if (!terrain) return true
    if (Math.abs(p.x) + radius > width / 2 || Math.abs(p.y) + radius > height / 2) return false
    const dx = p.x - x, dy = p.y - y
    const left = x + width / 2, top = y + height / 2
    const first = Math.floor((top + Math.min(0, dy) - radius) / tile)
    const last = Math.ceil((top + Math.max(0, dy) + radius) / tile)
    let allowed = bothElevations
    for (let row = first; row < last; row++) {
      const a = row * tile - radius - top, b = a + tile + radius * 2
      const start = dy ? Math.max(0, (dy > 0 ? a : b) / dy) : 0
      const end = dy ? Math.min(1, (dy > 0 ? b : a) / dy) : 1
      const from = Math.floor((left + dx * (dx > 0 ? start : end) - radius) / tile)
      const to = Math.ceil((left + dx * (dx > 0 ? end : start) + radius) / tile)
      for (let col = from; col < to; col++) {
        allowed &= elevations(terrain.cells[row * cols + col])
        if (!allowed) return false
      }
    }
    return true
  }

  function approach(x: number, y: number, goal: Point, size: number, range: ActionRange | undefined): Point {
    return reachableApproach(x, y, goal, size, range) ?? points![cellAt(level, x, y)]
  }

  function landingBand(goal: Point, range: ActionRange, size: number): LandingBand {
    const key = `${goal.x}/${goal.y}/${range.min}/${range.max}/${size}`
    const cached = landingBands.get(key)
    if (cached) return cached
    let floor = landingGround.get(size)
    if (!floor) {
      floor = new Int8Array(landingRows * landingCols)
      landingGround.set(size, floor)
    }
    const band: LandingBand = { firing: [], dry: [], nearby: new Map() }
    const extent = range.max + tile
    const left = Math.max(0, Math.floor((goal.x - extent + width / 2) / landingStep))
    const right = Math.min(landingCols - 1, Math.ceil((goal.x + extent + width / 2) / landingStep))
    const top = Math.max(0, Math.floor((goal.y - extent + height / 2) / landingStep))
    const bottom = Math.min(landingRows - 1, Math.ceil((goal.y + extent + height / 2) / landingStep))
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const x = col * landingStep - width / 2, y = row * landingStep - height / 2
        const index = row * landingCols + col
        if (!floor[index]) floor[index] = ground(x, y, size) ? 1 : -1
        if (floor[index] < 0) continue
        const point = { x, y }
        const points = inRange(point, goal, range) && visible(goal, x, y) ? band.firing : band.dry
        points.push(point)
      }
    }
    if (landingBands.size === 64) landingBands.delete(landingBands.keys().next().value!)
    landingBands.set(key, band)
    return band
  }

  function landingSite(
    x: number, y: number, goal: Point, range: ActionRange, size: number, tick: number, free: (x: number, y: number) => boolean,
  ): Point | undefined {
    const band = landingBand(goal, range, size)
    if (!band.firing.length && !band.dry.length) return undefined
    const cx = (Math.floor(x / tile) + 0.5) * tile, cy = (Math.floor(y / tile) + 0.5) * tile
    const key = `${cx}/${cy}`
    let nearby = band.nearby.get(key)
    if (!nearby) {
      const distance = (point: Point) => (point.x - cx) ** 2 + (point.y - cy) ** 2
      const closest = (points: Point[]) => points.length <= nearbyChecks
        ? points : [...points].sort((a, b) => distance(a) - distance(b)).slice(0, nearbyChecks)
      nearby = { firing: closest(band.firing), dry: closest(band.dry) }
      // Airborne callers query only from cells within the target's outer attack range.
      band.nearby.set(key, nearby)
    }
    return openLanding(band.firing, nearby.firing, tick, free) ?? openLanding(band.dry, nearby.dry, tick, free)
  }

  function directLanding(
    goal: Point, range: ActionRange, size: number, dx: number, dy: number, tick: number,
    free: (x: number, y: number) => boolean,
  ): Point | undefined {
    const pointAt = (distance: number): Point => ({
      x: Math.fround(goal.x + dx * distance), y: Math.fround(goal.y + dy * distance),
    })
    const legal = (point: Point) => inRange(point, goal, range) && ground(point.x, point.y, size) && visible(goal, point.x, point.y)
    const margin = Math.min(0.01, (range.max - range.min) / 2)
    const inner = range.min + margin, outer = range.max - margin
    const first = pointAt(inner)
    if (legal(first) && free(first.x, first.y)) return first

    const cuts = [range.min, range.max]
    if (terrain) {
      addFootprintCuts(goal.x + width / 2, dx)
      addFootprintCuts(goal.y + height / 2, dy)
      cuts.sort((a, b) => a - b)
    }

    function addFootprintCuts(origin: number, direction: number): void {
      if (!direction) return
      for (const edge of [origin - size, origin + size]) {
        const start = edge + direction * range.min, end = edge + direction * range.max
        const first = Math.ceil(Math.min(start, end) / tile)
        const last = Math.floor(Math.max(start, end) / tile)
        for (let boundary = first; boundary <= last; boundary++) {
          const distance = (boundary * tile - edge) / direction
          if (distance > range.min && distance < range.max) cuts.push(distance)
        }
      }
    }

    const candidates: Point[] = []
    function addCandidate(distance: number): void {
      const point = pointAt(distance)
      if (legal(point) && (point.x !== first.x || point.y !== first.y)
        && !candidates.some(p => p.x === point.x && p.y === point.y)) candidates.push(point)
    }

    // The footprint touches the same terrain throughout an open interval.
    for (let i = 1; i < cuts.length; i++) {
      if (cuts[i - 1] < cuts[i]) addCandidate((cuts[i - 1] + cuts[i]) / 2)
    }
    // Keep alternate points on long stretches when a representative landing is occupied.
    for (let i = 1; i <= 6; i++) addCandidate(inner + (outer - inner) * i / 6)
    return openLanding(candidates, candidates.slice(0, directNearbyChecks), tick, free)
  }

  function flightLanding(
    x: number, y: number, goal: Point, range: ActionRange, size: number, tick: number,
    previous: Landing | undefined, free: (x: number, y: number) => boolean,
  ): Landing | undefined {
    const firing = (point: Point) => inRange(point, goal, range) && visible(goal, point.x, point.y)
    if (previous) {
      const { point } = previous
      const nearby = Math.max(Math.abs(point.x - goal.x), Math.abs(point.y - goal.y)) < range.max + tile + landingStep
      if ((previous.firing ? firing(point) : nearby) && ground(point.x, point.y, size) && free(point.x, point.y)) return previous
    }

    const dx = x - goal.x, dy = y - goal.y
    const distance = Math.hypot(dx, dy)
    if (distance > range.max) return undefined
    const direct = distance > 0 && directLanding(goal, range, size, dx / distance, dy / distance, tick, free)
    if (direct) return { point: direct, firing: true }
    const point = landingSite(x, y, goal, range, size, tick, free)
    if (point) return { point, firing: firing(point) }
    return undefined
  }

  function clearLandings(): void {
    landingBands.clear()
    landingGround.clear()
  }

  function routesAround(geometry: RouteGeometry): ReturnType<typeof terrainRoutes> {
    return terrainRoutes(level, points, clear, geometry)
  }

  return { approach, routesAround, pace, landingSite, flightLanding, clearLandings, clear }
}
