import { bothElevations, cellAt, center, elevations, routes, tile, trailDistances, trailWidth, obstruction } from '../terrain.ts'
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

const landingStep = tile / 2
const landingChecks = 8

function openLanding(points: readonly Point[], nearby: readonly Point[], tick: number, free: (x: number, y: number) => boolean): Point | undefined {
  const close = nearby.find(({ x, y }) => free(x, y))
  if (close || points.length <= nearby.length) return close
  // Rotate through the rest so a crowded approach cannot hide an open landing indefinitely.
  const start = (tick * landingChecks) % points.length
  for (let i = 0; i < landingChecks; i++) {
    const point = points[(start + i) % points.length]
    if (!nearby.includes(point) && free(point.x, point.y)) return point
  }
  return undefined
}

export function navigation(
  level: Level, ground: (x: number, y: number, size: number) => boolean, visible: (goal: Point, x: number, y: number) => boolean,
) {
  const { width, height, terrain } = level
  const road = terrain && trailDistances(level)
  const fields = new Map<number, Map<string, Field>>()
  const footprints = new Map<number, NonNullable<Level['terrain']>['cells']>()
  const points = terrain?.cells.map((_, i) => center(level, i))
  const cols = width / tile
  const landingCols = Math.floor(width / landingStep) + 1
  const landingRows = Math.floor(height / landingStep) + 1
  const landingGround = new Map<number, Int8Array>()
  const landingBands = new Map<string, LandingBand>()

  function pace(x: number, y: number): number {
    return road && road(x, y) <= trailWidth ? 1.4 : 1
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
    if (!terrain || !points || clear(x, y, goal, size)) return goal
    const start = { x, y }
    if (range) {
      const stop = attackPosition(start, goal, range)
      if (stop !== start && clear(x, y, stop, size)) return stop
    }
    let cells = footprints.get(size)
    if (!cells) {
      cells = size <= radius ? terrain.cells
        : terrain.cells.map((ground, i) => obstruction(level, points[i].x, points[i].y, size) ? 'mountain' : ground)
      footprints.set(size, cells)
    }
    let routesByGoal = fields.get(size)
    if (!routesByGoal) {
      routesByGoal = new Map()
      fields.set(size, routesByGoal)
    }
    const destination = cellAt(level, goal.x, goal.y)
    const source = cellAt(level, x, y)
    const key = range ? `${destination}/${range.min}/${range.max}` : String(destination)
    let field = routesByGoal.get(key)
    const stop = field?.stops.get(source)
    if (!field || (range && (field.goal.x !== goal.x || field.goal.y !== goal.y)
      && (field.next[source] < 0 || (stop && !inRange(stop, goal, range))))) {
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
            if (inRange(stop, goal, range) && clear(p.x, p.y, stop, size)) stops.set(i, stop)
          }
        }
      }
      field = { next: routes(cols, cells, range ? [...stops.keys()] : destination), stops, goal: { ...goal } }
      if (!routesByGoal.has(key) && routesByGoal.size === 32) routesByGoal.delete(routesByGoal.keys().next().value!)
      routesByGoal.set(key, field)
    }
    let i = source
    for (let step = 0; step < 5; step++) {
      const next = field.next[i]
      if (next < 0 || next === i || !clear(x, y, points[next], size)) break
      i = next
    }
    const end = field.stops.get(i)
    if (end && clear(x, y, end, size)) return end
    return points[i]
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
      const closest = (points: Point[]) => points.length <= landingChecks
        ? points : [...points].sort((a, b) => distance(a) - distance(b)).slice(0, landingChecks)
      nearby = { firing: closest(band.firing), dry: closest(band.dry) }
      // Airborne callers query only from cells within the target's outer attack range.
      band.nearby.set(key, nearby)
    }
    return openLanding(band.firing, nearby.firing, tick, free) ?? openLanding(band.dry, nearby.dry, tick, free)
  }

  function clearLandings(): void {
    landingBands.clear()
    landingGround.clear()
  }

  return { approach, pace, landingSite, clearLandings, clear }
}
