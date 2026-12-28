import type { Level, Point } from './world.ts'

export const tile = 12
export type Ground = 'grass' | 'high' | 'slope' | 'cliff' | 'ravine' | 'water' | 'mountain' | 'tree'
export type Terrain = Readonly<{
  cells: readonly Ground[]
  trail: readonly Point[]
}>

// A footprint must share one elevation across all touched cells. Ramps accept either.
const low = 1, high = 2
export const bothElevations = low | high

export function elevations(cell: Ground): number {
  return cell === 'grass' ? low : cell === 'high' ? high : cell === 'slope' ? bothElevations : 0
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

export function obstruction({ width, height, terrain }: Level, x: number, y: number, size: number) {
  if (Math.abs(x) + size > width / 2 || Math.abs(y) + size > height / 2) return 'edge'
  if (!terrain) return
  const left = Math.floor((x + width / 2 - size) / tile), right = Math.ceil((x + width / 2 + size) / tile)
  const top = Math.floor((y + height / 2 - size) / tile), bottom = Math.ceil((y + height / 2 + size) / tile)
  let allowed = bothElevations
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const cell = terrain.cells[row * (width / tile) + col]
      const layers = elevations(cell)
      if (!layers) return cell
      allowed &= layers
      if (!allowed) return 'cliff'
    }
  }
}

// Stamp the same world-space centerline for the ground painter and both armies.
export const trailWidth = 12
export function trailDistances({ width, height, terrain }: Level) {
  const distances = new Uint8Array(width * height).fill(255)
  for (const point of terrain!.trail) {
    const cx = Math.round(point.x + width / 2), cy = Math.round(point.y + height / 2)
    const reach = trailWidth + 6
    for (let y = Math.max(0, cy - reach); y <= cy + reach && y < height; y++) {
      for (let x = Math.max(0, cx - reach); x <= cx + reach && x < width; x++) {
        const i = y * width + x
        const squared = (x - cx) ** 2 + (y - cy) ** 2
        if (squared < distances[i] ** 2) distances[i] = Math.round(Math.sqrt(squared))
      }
    }
  }
  return (x: number, y: number) => distances[Math.floor(y + height / 2) * width + Math.floor(x + width / 2)]
}

// Reverse flood. A diagonal must have room for both shoulders of the moving unit.
export function routes(cols: number, cells: readonly Ground[], destination: number): Int32Array {
  const next = new Int32Array(cells.length).fill(-1)
  const queue = new Int32Array(cells.length)
  next[destination] = queue[0] = destination
  const steps = [1, -1, cols, -cols, cols + 1, cols - 1, 1 - cols, -1 - cols]
  let end = 1
  for (let head = 0; head < end; head++) {
    const i = queue[head]
    for (const step of steps) {
      const j = i + step
      if (next[j] !== -1 || Math.abs(j % cols - i % cols) > 1) continue
      const row = Math.round(step / cols) * cols
      const shared = elevations(cells[i]) & elevations(cells[j])
      if (!(shared & elevations(cells[i + row]) & elevations(cells[j - row]))) continue
      next[j] = i
      queue[end++] = j
    }
  }
  return next
}
