import { bothElevations, ground, grounds, type Ground } from './content/ground.ts'
import { crossesWater, type Moat } from './fort.ts'
import type { Level, Point } from './world.ts'
import type { RoadSurface } from './generation/world-network.ts'
import type { WorldBattle } from './generation/world-settlements.ts'

export const tile = 12
const groundIds = Object.values(ground)
export const elevationsByGround = new Uint8Array(Math.max(...groundIds) + 1)
for (const id of groundIds) elevationsByGround[id] = grounds[id].elevations

export type { Ground } from './content/ground.ts'
export { bothElevations } from './content/ground.ts'
export type Plot = Readonly<Point & { width: number, height: number }>
export type Street = Readonly<{
  a: Point
  b: Point
  radius: number
  surface: RoadSurface
  kind: 'main' | 'secondary' | 'lane'
}>
export type DistrictMoat = Readonly<Point & { moat: Moat, liquid: Ground }>
export type Terrain = Readonly<{
  cells: readonly Ground[]
  trail: readonly Point[]
  paths?: readonly Point[]
  plots?: readonly Plot[]
  streets?: readonly Street[]
  world?: WorldBattle
  moats?: readonly DistrictMoat[]
}>

// A footprint must share one elevation across all touched cells. Ramps accept either.
export function elevations(cell: Ground | undefined): number {
  return cell === undefined ? 0 : elevationsByGround[cell]
}

export function walkable(cell: Ground): boolean {
  return elevations(cell) !== 0
}

type Bounds = Pick<Level, 'width' | 'height'>
export function cellAt({ width, height }: Bounds, x: number, y: number): number {
  return Math.floor((y + height / 2) / tile) * (width / tile) + Math.floor((x + width / 2) / tile)
}

export function center({ width, height }: Bounds, i: number): Point {
  const cols = width / tile
  return { x: (i % cols + 0.5) * tile - width / 2, y: (Math.floor(i / cols) + 0.5) * tile - height / 2 }
}

export function moatObstruction(moats: readonly DistrictMoat[], x: number, y: number, toX: number, toY: number, size: number) {
  for (const { x: dx, y: dy, moat, liquid } of moats) {
    // Reject distant channels before projecting the segment into the fort's axes.
    const reach = (moat.belt?.reach ?? 2 * moat.geometry.outerBank) + 2 * size
    const cx = dx + moat.center.x, cy = dy + moat.center.y
    if (Math.min(x, toX) > cx + reach || Math.max(x, toX) < cx - reach
      || Math.min(y, toY) > cy + reach || Math.max(y, toY) < cy - reach) continue
    if (crossesWater(moat, x - dx, y - dy, toX - dx, toY - dy, size)) return liquid
  }
}

export function obstruction({ width, height, terrain }: Level, x: number, y: number, size: number) {
  if (Math.abs(x) + size > width / 2 || Math.abs(y) + size > height / 2) return 'edge'
  if (!terrain) return
  if (terrain.moats) {
    const liquid = moatObstruction(terrain.moats, x, y, x, y, size)
    if (liquid) return liquid
  }
  const left = Math.floor((x + width / 2 - size) / tile), right = Math.ceil((x + width / 2 + size) / tile)
  const top = Math.floor((y + height / 2 - size) / tile), bottom = Math.ceil((y + height / 2 + size) / tile)
  let allowed = bothElevations
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const cell = terrain.cells[row * (width / tile) + col]
      const layers = elevations(cell)
      if (!layers) return cell
      allowed &= layers
      if (!allowed) return ground.cliff
    }
  }
}

// Stamp the same world-space centerline for the ground painter and both armies.
export const trailWidth = 12, pathWidth = 6
export const vergeWidth = 28, vergeDepth = 24
export function roadVerges(dx: number, dy: number): boolean {
  const y = Math.max(-dy, dy - vergeDepth, 0)
  return dx * dx + y * y < vergeWidth ** 2
}

export function trailDistances({ width, height, terrain }: Level) {
  return roadDistances(terrain!.trail, width, height, trailWidth + 6)
}

export function roadDistances(trail: readonly Point[], width: number, height: number, reach: number) {
  const distances = new Uint8Array(width * height).fill(255)
  for (const point of trail) {
    const cx = Math.round(point.x + width / 2), cy = Math.round(point.y + height / 2)
    for (let y = Math.max(0, cy - reach); y <= cy + reach && y < height; y++) {
      for (let x = Math.max(0, cx - reach); x <= cx + reach && x < width; x++) {
        const i = y * width + x
        const squared = (x - cx) ** 2 + (y - cy) ** 2
        if (squared < distances[i] ** 2) distances[i] = Math.round(Math.sqrt(squared))
      }
    }
  }
  return (x: number, y: number) => {
    const col = Math.floor(x + width / 2), row = Math.floor(y + height / 2)
    return col < 0 || col >= width || row < 0 || row >= height ? 255 : distances[row * width + col]
  }
}

type ElevationGrid = { length: number, layers: (i: number) => number }

export function routes(
  cols: number, cells: readonly Ground[] | ElevationGrid, destinations: number | readonly number[], moves?: (from: number, to: number) => boolean,
): Int32Array {
  const grid = 'layers' in cells ? cells : { length: cells.length, layers: (i: number) => elevationsByGround[cells[i]] }
  return expandRoutes(cols, grid, destinations, moves, new Int32Array(grid.length)).next
}

// Keep the outstanding queue in order so later requests make the same choices as a full flood.
export function expandRoutes(
  cols: number, { length, layers }: ElevationGrid, seeds: number | readonly number[] | Int32Array,
  moves: ((from: number, to: number) => boolean) | undefined, queue: Int32Array,
  source?: number, previous?: Int32Array,
) {
  const next = previous ?? new Int32Array(length).fill(-1)
  const pending = typeof seeds === 'number' ? [seeds] : seeds
  queue.set(pending)
  let end = pending.length
  if (!previous) for (const i of pending) next[i] = i
  const steps = [1, -1, cols, -cols, cols + 1, cols - 1, 1 - cols, -1 - cols]
  let head = 0
  for (; head < end; head++) {
    if (source !== undefined && next[source] >= 0) break
    const i = queue[head]
    const allowed = layers(i)
    const col = i % cols
    const edge = col === 0 || col === cols - 1
    for (let k = 0; k < steps.length; k++) {
      const j = i + steps[k]
      if (next[j] !== -1 || (edge && Math.abs(j % cols - col) > 1)) continue
      const shared = allowed & layers(j)
      if (!shared) continue
      if (k >= 4) {
        const row = k < 6 ? cols : -cols
        if (!(shared & layers(i + row) & layers(j - row))) continue
      }
      if (moves && !moves(j, i)) continue
      next[j] = i
      queue[end++] = j
    }
  }
  return { next, frontier: head < end ? queue.slice(head, end) : undefined }
}

export function distanceToSegmentSquared(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2
}
