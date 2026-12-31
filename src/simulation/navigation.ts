import { ground, type Ground } from '../content/ground.ts'
import { bothElevations, cellAt, center, distanceToSegmentSquared, elevations, elevationsByGround, expandRoutes, pathWidth, tile, trailWidth, moatObstruction, obstruction } from '../terrain.ts'
import { radius } from '../world-core.ts'
import type { Level, Point } from '../world.ts'

export const turns = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3, 1.47, -1.47].map(angle => [Math.cos(angle), Math.sin(angle)])

export type ActionRange = Readonly<{ min: number, max: number }>
export type PostBounds = Readonly<{ home: Point, leash: number, right: number, top: number, bottom: number }>
export type ActionRoute = Readonly<{ range: ActionRange, post?: PostBounds }>
export type RouteRange = ActionRange | ActionRoute | undefined

export function actionRouteKey(goal: Point, { range, post }: ActionRoute): string {
  return `action/${goal.x}/${goal.y}/${range.min}/${range.max}`
    + (post ? `/${post.home.x}/${post.home.y}/${post.leash}/${post.right}/${post.top}/${post.bottom}` : '')
}

export function withinPost(post: PostBounds, from: Point, x: number, y: number): boolean {
  const { home, leash, right, top, bottom } = post
  if (Math.abs(x) > right || y < top || y > bottom) return false
  const stray = (x - home.x) ** 2 + (y - home.y) ** 2
  return stray <= leash ** 2 || stray < (from.x - home.x) ** 2 + (from.y - home.y) ** 2
}

export function actionStep(from: Point, to: Point, goal: Point, { range, post }: ActionRoute): boolean {
  if (post) {
    if (!withinPost(post, from, to.x, to.y)) return false
    const { home, leash } = post
    if ((to.x - home.x) ** 2 + (to.y - home.y) ** 2 > leash ** 2
      && (to.x - home.x) * (to.x - from.x) + (to.y - home.y) * (to.y - from.y) > 0) return false
  }
  const dx = from.x - goal.x, dy = from.y - goal.y, min = range.min ** 2
  // Until a bow clears its inner range, its movement must take it away from the target.
  return dx * dx + dy * dy < min
    ? dx * (to.x - from.x) + dy * (to.y - from.y) >= 0
    : distanceToSegmentSquared(goal, from, to) >= min - 1e-8
}

export function actionPosition(from: Point, goal: Point, range: ActionRange): Point {
  const dx = from.x - goal.x, dy = from.y - goal.y
  const distance = Math.hypot(dx, dy)
  if (!distance || distance >= range.min) return attackPosition(from, goal, range)
  const inner = (range.min + Math.min(0.01, (range.max - range.min) / 2)) / distance
  return { x: goal.x + dx * inner, y: goal.y + dy * inner }
}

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

type RouteField = { next: Int32Array, stops: ReadonlyMap<number, Point> }
type Field = RouteField & { goal: Point, frontier?: Int32Array }

// Each worker runs one flood at a time. A paused search retains only its frontier.
let routeQueue = new Int32Array(0)

export function neighboringSizes<T>(fields: ReadonlyMap<number, T>, size: number) {
  let low = -Infinity, high = Infinity
  for (const radius of fields.keys()) {
    if (radius < size) low = Math.max(low, radius)
    if (radius > size) high = Math.min(high, radius)
  }
  return { smaller: fields.get(low), larger: fields.get(high) }
}

type LandingPoints = { firing: Point[], dry: Point[] }
type LandingBand = LandingPoints & { nearby: Map<string, LandingPoints> }
type LandingPass = { band: LandingBand, next: number, stalled: Set<string> }
export type Landing = Readonly<{ point: Point, firing: boolean }>

export function landingSearch() {
  return {
    cursor: 0, stalled: 0, closest: Infinity,
    rejected: undefined as { point: Point, until: number } | undefined,
    pass: undefined as LandingPass | undefined,
  }
}

type LandingSearch = ReturnType<typeof landingSearch>

const landingStallTicks = 4
const landingRetryTicks = 20

export function blockedLanding(
  search: LandingSearch, previous: Point | undefined, point: Point, distance: number, tick: number,
): boolean {
  if (point !== previous || distance < search.closest - 1e-4) {
    search.closest = distance
    search.stalled = 0
    return false
  }
  if (++search.stalled < landingStallTicks) return false
  search.rejected = { point, until: tick + landingRetryTicks }
  return true
}

function landingFree(search: LandingSearch, tick: number, free: (x: number, y: number) => boolean): (x: number, y: number) => boolean {
  const rejected = search.rejected
  return rejected && tick < rejected.until
    ? (x, y) => Math.hypot(x - rejected.point.x, y - rejected.point.y) > 1e-4 && free(x, y)
    : free
}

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

const dryLandingBatch = 16

function ringPoint(index: number, x: number, y: number): Point {
  const ring = Math.ceil((Math.sqrt(index + 1) - 1) / 2)
  if (!ring) return { x, y }
  const side = 2 * ring
  const offset = index - (side - 1) ** 2
  const along = (offset % side - ring) * landingStep
  const edge = ring * landingStep
  if (offset < side) return { x: x + along, y: y - edge }
  if (offset < 2 * side) return { x: x + edge, y: y + along }
  if (offset < 3 * side) return { x: x - along, y: y + edge }
  return { x: x - edge, y: y - along }
}

type SegmentClear = (x: number, y: number, goal: Point, size: number) => boolean
type Step = (from: number, to: number) => boolean
export type TileBounds = { left: number, right: number, top: number, bottom: number }
type StepCache = {
  edges: Uint16Array
  passable: Step
  refresh: (bounds: TileBounds) => void
}
type TerrainGrid = {
  centers: readonly Point[]
  cells: readonly Ground[]
  passable: Step
  cache?: StepCache
  routesByGoal: Map<string, Field>
}
type RouteGeometry = Readonly<{
  cacheSteps: (cols: number, length: number, test: Step, resample: (i: number) => void, larger?: Uint16Array) => StepCache
  clear: SegmentClear
  blocked: (x: number, y: number, size: number) => boolean
  visible: (goal: Point, x: number, y: number) => boolean
}>

function terrainRoutes(level: Level, terrainPoints: readonly Point[] | undefined, clearTerrain: SegmentClear, geometry: RouteGeometry | undefined) {
  const { width, height, terrain } = level
  const cols = width / tile
  const tileOnly = !geometry && !terrain?.moats
  let points = terrainPoints
  const grids = new Map<number, TerrainGrid>()
  const nearby: number[] = []
  const clear: SegmentClear = geometry
    ? (x, y, goal, size) => geometry.clear(x, y, goal, size) && clearTerrain(x, y, goal, size)
    : clearTerrain

  function firing(point: Point, goal: Point, range: ActionRange): boolean {
    return inRange(point, goal, range) && (!geometry || geometry.visible(goal, point.x, point.y))
  }

  function bounds({ x, y }: Point, extent: number): TileBounds {
    return {
      left: Math.max(0, Math.floor((x - extent + width / 2) / tile)),
      right: Math.min(cols - 1, Math.floor((x + extent + width / 2) / tile)),
      top: Math.max(0, Math.floor((y - extent + height / 2) / tile)),
      bottom: Math.min(height / tile - 1, Math.floor((y + extent + height / 2) / tile)),
    }
  }

  function nearbyCells(i: number): readonly number[] {
    const col = i % cols, row = Math.floor(i / cols)
    nearby.length = 0
    for (let y = Math.max(0, row - 1); y <= row + 1 && y < height / tile; y++) {
      for (let x = Math.max(0, col - 1); x <= col + 1 && x < cols; x++) nearby.push(y * cols + x)
    }
    return nearby
  }

  function buildGrid(size: number): TerrainGrid {
    const routesByGoal = new Map<string, Field>()
    const centers = points ??= Array.from({ length: cols * height / tile }, (_, i) => center(level, i))
    const sample = ({ x, y }: Point, i: number) =>
      obstruction(level, x, y, size) || geometry?.blocked(x, y, size) ? ground.mountain : terrain?.cells[i] ?? ground.grass
    const { smaller, larger } = neighboringSizes(grids, size)
    const cells = terrain && tileOnly && size <= radius ? undefined : new Array<Ground>(centers.length)
    if (cells) for (let i = 0; i < cells.length; i++) {
      if (larger && elevations(larger.cells[i])) cells[i] = larger.cells[i]
      else if (smaller && !elevations(smaller.cells[i])) cells[i] = ground.mountain
      else cells[i] = sample(centers[i], i)
    }
    function test(from: number, to: number) {
      const a = centers[from]
      return clear(a.x, a.y, centers[to], size)
    }
    const cache = geometry?.cacheSteps(cols, centers.length, test, i => {
      cells![i] = sample(centers[i], i)
    }, larger?.cache?.edges)
    return { centers, cells: cells ?? terrain!.cells, passable: cache?.passable ?? test, cache, routesByGoal }
  }

  function routeGrid(size: number) {
    let grid = grids.get(size)
    if (!grid) {
      grid = buildGrid(size)
      grids.set(size, grid)
    }
    return grid
  }

  function reachableApproach(
    x: number, y: number, goal: Point, size: number, query: RouteRange,
  ): Point | undefined {
    const action = query && 'range' in query ? query : undefined
    const range = query && 'range' in query ? query.range : query
    if (!action && clear(x, y, goal, size)) return goal
    if (!terrain && !action) return undefined
    const start = { x, y }
    const step = (from: Point, to: Point) => (!action || actionStep(from, to, goal, action)) && clear(from.x, from.y, to, size)
    if (range) {
      const stop = action ? actionPosition(start, goal, range) : attackPosition(start, goal, range)
      if ((stop !== start || action) && (!action || (!obstruction(level, stop.x, stop.y, size) && inRange(stop, goal, range)))
        && step(start, stop) && (!geometry || geometry.visible(goal, stop.x, stop.y))) return stop
    }
    if (!terrain && (!Number.isInteger(cols) || height % tile)) return undefined
    const { centers, cells, passable, routesByGoal } = routeGrid(size)
    const destination = cellAt(level, goal.x, goal.y)
    const source = cellAt(level, x, y)
    const post = action?.post
    const key = action ? actionRouteKey(goal, action)
      : range ? `${destination}/${range.min}/${range.max}`
      : geometry ? `${goal.x}/${goal.y}` : String(destination)
    let field = routesByGoal.get(key)
    if (field?.frontier && !(field.next[source] >= 0)) {
      field.frontier = expandRoutes(cols, cells, field.frontier, geometry ? passable : undefined, routeQueue, source, field.next).frontier
    }
    const stop = field?.stops.get(source)
    if (!field || (range && (field.goal.x !== goal.x || field.goal.y !== goal.y)
      && (field.next[source] < 0 || (stop && !firing(stop, goal, range))))) {
      const stops = new Map<number, Point>()
      if (range) {
        const extent = range.max + Math.SQRT1_2 * tile
        const { left, right, top, bottom } = bounds(goal, extent)
        for (let row = top; row <= bottom; row++) {
          for (let col = left; col <= right; col++) {
            const i = row * cols + col
            const p = centers[i]
            if (!elevations(cells[i]) || (p.x - goal.x) ** 2 + (p.y - goal.y) ** 2 > extent ** 2) continue
            const stop = action ? actionPosition(p, goal, range) : attackPosition(p, goal, range)
            if (firing(stop, goal, range) && (!post || withinPost(post, post.home, stop.x, stop.y))
              && (!action || !obstruction(level, stop.x, stop.y, size)) && step(p, stop)) stops.set(i, stop)
          }
        }
      } else if (geometry) {
        for (const i of nearbyCells(destination)) {
          const p = centers[i]
          if (elevations(cells[i]) && clear(p.x, p.y, goal, size)) stops.set(i, goal)
        }
      }
      const moves = action ? (from: number, to: number) =>
        actionStep(centers[from], centers[to], goal, action) && passable(from, to) : geometry ? passable : undefined
      if (routeQueue.length < cells.length) routeQueue = new Int32Array(cells.length)
      const search = expandRoutes(cols, cells, range || geometry ? [...stops.keys()] : destination, moves, routeQueue, action ? undefined : source)
      field = { ...search, stops, goal: { ...goal } }
      if (!routesByGoal.has(key) && routesByGoal.size === 32) routesByGoal.delete(routesByGoal.keys().next().value!)
      routesByGoal.set(key, field)
    }
    return followRoute(start, source, centers, field, step, point => !geometry || !range || firing(point, goal, range), action)
  }

  function followRoute(
    start: Point, source: number, centers: readonly Point[], field: RouteField, step: (from: Point, to: Point) => boolean,
    validStop: (point: Point) => boolean, action: ActionRoute | undefined,
  ): Point | undefined {
    const { x, y } = start
    const { next, stops } = field
    function follow(from: number): Point | undefined {
      let i = from
      if (next[i] < 0 || !centers[i]) return undefined
      for (let lookahead = 0; lookahead < 5; lookahead++) {
        const neighbor = next[i]
        if (neighbor < 0 || neighbor === i || !step(start, centers[neighbor])) break
        i = neighbor
      }
      const end = stops.get(i)
      if (end && step(start, end) && validStop(end)) return end
      const waypoint = centers[i]
      if (action && waypoint.x === x && waypoint.y === y) return undefined
      return (tileOnly && !action) || step(start, waypoint) ? waypoint : undefined
    }

    const waypoint = follow(source)
    if (waypoint || (!action && next[source] >= 0)) return waypoint
    // A walkable position can share a tile with a blocked center.
    let nearest = Infinity
    let best: Point | undefined
    let bestIndex = source
    for (const neighbor of nearbyCells(source)) {
      if (neighbor === source || next[neighbor] < 0) continue
      const p = centers[neighbor]
      const distance = (x - p.x) ** 2 + (y - p.y) ** 2
      if (distance >= nearest || !step(start, p)) continue
      const candidate = action ? follow(neighbor) : p
      if (!candidate) continue
      nearest = distance
      best = candidate
      bestIndex = neighbor
    }
    return action ? best : follow(bestIndex)
  }

  function invalidate(point: Point | undefined, reach: number): void {
    if (!point) return grids.clear()
    for (const [size, grid] of grids) {
      grid.routesByGoal.clear()
      // A step can cross the footprint with both endpoints outside it.
      grid.cache?.refresh(bounds(point, reach + size + 2 * tile))
    }
  }

  return { reachableApproach, routeGrid, nearbyCells, followRoute, clear, invalidate }
}

function roadMask({ width, height, terrain }: Level) {
  if (!terrain || (!terrain.trail.length && !terrain.paths?.length)) return
  const bits = new Uint32Array(Math.ceil(width * height / 32))
  function mark(points: readonly Point[], reach: number) {
    // Match roadDistances: round(d) <= reach iff integer d² <= reach² + reach.
    const limit = reach * (reach + 1)
    for (const point of points) {
      const cx = Math.round(point.x + width / 2), cy = Math.round(point.y + height / 2)
      for (let y = Math.max(0, cy - reach); y <= cy + reach && y < height; y++) {
        const half = Math.floor(Math.sqrt(limit - (y - cy) ** 2))
        const end = Math.min(width - 1, cx + half)
        for (let x = Math.max(0, cx - half); x <= end; x++) {
          const i = y * width + x
          bits[i >>> 5] |= 1 << (i & 31)
        }
      }
    }
  }
  mark(terrain.trail, trailWidth)
  if (terrain.paths) mark(terrain.paths, pathWidth)
  return (x: number, y: number) => {
    const col = Math.floor(x + width / 2), row = Math.floor(y + height / 2)
    if (col < 0 || col >= width || row < 0 || row >= height) return false
    const i = row * width + col
    return !!(bits[i >>> 5] & (1 << (i & 31)))
  }
}

const blockSize = 8

export function navigation(
  level: Level, ground: (x: number, y: number, size: number) => boolean, visible: (goal: Point, x: number, y: number) => boolean,
) {
  const { width, height, terrain } = level
  const onRoad = roadMask(level)
  const points = terrain?.cells.map((_, i) => center(level, i))
  const cols = width / tile
  const rows = height / tile
  const blockCols = Math.ceil(cols / blockSize)
  const blocks = new Uint8Array(terrain ? blockCols * Math.ceil(rows / blockSize) : 0).fill(bothElevations)
  if (terrain) {
    for (let row = 0; row < rows; row++) {
      const base = Math.floor(row / blockSize) * blockCols
      for (let col = 0; col < cols; col++) {
        blocks[base + Math.floor(col / blockSize)] &= elevationsByGround[terrain.cells[row * cols + col]]
      }
    }
  }
  const { reachableApproach } = terrainRoutes(level, points, clear, undefined)
  const landingCols = Math.floor(width / landingStep) + 1
  const landingRows = Math.floor(height / landingStep) + 1
  const landingGround = new Map<number, Int8Array>()
  const landingBands = new Map<string, LandingBand>()

  function pace(x: number, y: number): number {
    return onRoad?.(x, y) ? 1.4 : 1
  }

  // A shared elevation across the bounding rectangle proves the whole sweep is clear.
  // A blocked corner outside the sweep still needs the exact row test.
  function clearBlocks(first: number, last: number, left: number, right: number): boolean {
    if (first < 0 || last > rows || left < 0 || right > width) return false
    const from = Math.floor(left / (tile * blockSize)), to = Math.ceil(right / (tile * blockSize))
    const end = Math.ceil(last / blockSize)
    let shared = bothElevations
    for (let row = Math.floor(first / blockSize); row < end; row++) {
      for (let col = from; col < to; col++) {
        shared &= blocks[row * blockCols + col]
        if (!shared) return false
      }
    }
    return true
  }

  function clear(x: number, y: number, p: Point, radius: number): boolean {
    if (!terrain) return true
    if (Math.abs(p.x) + radius > width / 2 || Math.abs(p.y) + radius > height / 2) return false
    if (terrain.moats && moatObstruction(terrain.moats, x, y, p.x, p.y, radius)) return false
    const dx = p.x - x, dy = p.y - y
    const left = x + width / 2, top = y + height / 2
    const first = Math.floor((top + Math.min(0, dy) - radius) / tile)
    const last = Math.ceil((top + Math.max(0, dy) + radius) / tile)
    if (last - first >= 6 && clearBlocks(first, last, left + Math.min(0, dx) - radius, left + Math.max(0, dx) + radius)) return true
    let allowed = bothElevations
    for (let row = first; row < last; row++) {
      const a = row * tile - radius - top, b = a + tile + radius * 2
      const start = dy ? Math.max(0, (dy > 0 ? a : b) / dy) : 0
      const end = dy ? Math.min(1, (dy > 0 ? b : a) / dy) : 1
      const from = Math.floor((left + dx * (dx > 0 ? start : end) - radius) / tile)
      const to = Math.ceil((left + dx * (dx > 0 ? end : start) + radius) / tile)
      for (let col = from; col < to; col++) {
        allowed &= elevationsByGround[terrain.cells[row * cols + col]]
        if (!allowed) return false
      }
    }
    return true
  }

  function approach(x: number, y: number, goal: Point, size: number, range: ActionRange | undefined): Point {
    return reachableApproach(x, y, goal, size, range) ?? { x, y }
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
    x: number, y: number, goal: Point, range: ActionRange, size: number, tick: number,
    free: (x: number, y: number) => boolean,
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
    previous: Landing | undefined, free: (x: number, y: number) => boolean, search?: LandingSearch,
  ): Landing | undefined {
    const available = search ? landingFree(search, tick, free) : free
    const firing = (point: Point) => inRange(point, goal, range) && visible(goal, point.x, point.y)
    const nearby = (point: Point) => Math.max(Math.abs(point.x - goal.x), Math.abs(point.y - goal.y)) < range.max + tile + landingStep
    if (previous) {
      const { point } = previous
      if ((previous.firing ? firing(point) : nearby(point)) && ground(point.x, point.y, size) && available(point.x, point.y)) return previous
    }

    const dx = x - goal.x, dy = y - goal.y
    const distance = Math.hypot(dx, dy)
    if (distance > range.max && !search?.rejected) return undefined
    if (search?.rejected) {
      const pass = search.pass ??= { band: landingBand(goal, range, size), next: 0, stalled: new Set<string>() }
      const { band } = pass
      if (tick < search.rejected.until) pass.stalled.add(`${search.rejected.point.x}/${search.rejected.point.y}`)
      const freeInPass = (x: number, y: number) => !pass.stalled.has(`${x}/${y}`) && available(x, y)
      const end = band.firing.length + band.dry.length
      // Keep the candidate order for the pass even when the target moves. Recheck each pad against the current target.
      const stop = Math.min(end, pass.next + 2 * rotatingChecks)
      while (pass.next < stop) {
        const index = pass.next++
        const point = band.firing[index] ?? band.dry[index - band.firing.length]
        const canFire = firing(point)
        if ((canFire || (index >= band.firing.length && nearby(point))) && ground(point.x, point.y, size)
          && freeInPass(point.x, point.y)) return { point, firing: canFire }
      }
      if (pass.next < end) return undefined
      search.pass = undefined
      const direct = distance > 0 && directLanding(goal, range, size, dx / distance, dy / distance, tick, freeInPass)
      return direct ? { point: direct, firing: true } : undefined
    }
    const direct = distance > 0 && directLanding(goal, range, size, dx / distance, dy / distance, tick, available)
    if (direct) return { point: direct, firing: true }
    const point = landingSite(x, y, goal, range, size, tick, available)
    if (point) return { point, firing: firing(point) }
    return undefined
  }

  function dryLanding(
    x: number, y: number, anchor: Point, size: number, tick: number, search: LandingSearch,
    previous: Landing | undefined, free: (x: number, y: number) => boolean,
  ): Landing | undefined {
    const available = landingFree(search, tick, free)
    const legal = (point: Point) => ground(point.x, point.y, size) && available(point.x, point.y)
    if (previous && legal(previous.point)) return previous
    const here = { x, y }
    const close = legal(here) ? here : legal(anchor) ? anchor : undefined
    if (close) return { point: close, firing: false }

    const col = Math.round((anchor.x + width / 2) / landingStep)
    const row = Math.round((anchor.y + height / 2) / landingStep)
    const outer = Math.max(col, landingCols - 1 - col, row, landingRows - 1 - row)
    const local = (2 * Math.min(outer, 8) + 1) ** 2
    const distant = (2 * outer + 1) ** 2 - local
    const startX = col * landingStep - width / 2, startY = row * landingStep - height / 2
    // Revisit nearby ground as troops move while extending the search across the rest of the map.
    for (let i = 0; i < dryLandingBatch; i++) {
      const probe = search.cursor++
      const nearby = ringPoint(probe % local, startX, startY)
      if (legal(nearby)) return { point: nearby, firing: false }
      if (!distant) continue
      const farther = ringPoint(local + probe % distant, startX, startY)
      if (legal(farther)) return { point: farther, firing: false }
    }
    return undefined
  }

  function clearLandings(): void {
    landingBands.clear()
    landingGround.clear()
  }

  function routesAround(geometry: RouteGeometry): ReturnType<typeof terrainRoutes> {
    return terrainRoutes(level, points, clear, geometry)
  }

  return { approach, reachableApproach, routesAround, pace, landingSite, flightLanding, dryLanding, clearLandings, clear }
}

export const coincidentRetreatTurns = [...turns, [0, 1], [0, -1], ...turns.map(([cos, sin]) => [-cos, -sin])]
