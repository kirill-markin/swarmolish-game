import { mix, type WorldLayout } from './campaign-base.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import type { Point } from '../world.ts'

export const worldStep = 384
export const worldCols = 384
export const worldWidth = worldCols * worldStep
const directions = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]

// The clearing stays at the simulation origin. Move the map around it in
// whole blocks so overview samples and drainage stay on the same lattice.
export function worldGrid(seed: number, layout: WorldLayout) {
  const worldRows = layout === 3 ? 240 : 432
  const worldHeight = worldRows * worldStep
  function offset(salt: number, cells: number) {
    if (layout === 3) return 0
    const block = 4
    const range = layout === 4 ? 8 : cells / (4 * block)
    return (mix(seed ^ salt) % (2 * range + 1) - range) * block * worldStep
  }
  const centerX = offset(0x74f4a8d1, worldCols), centerY = offset(0x37b9ae71, worldRows)
  const left = centerX - worldWidth / 2, top = centerY - worldHeight / 2

  const gridPoint = (i: number): Point => ({
    x: (i % worldCols + .5) * worldStep + left,
    y: (Math.floor(i / worldCols) + .5) * worldStep + top,
  })

  function gridIndex(x: number, y: number) {
    const col = Math.floor((x - left) / worldStep)
    const row = Math.floor((y - top) / worldStep)
    return col < 0 || col >= worldCols || row < 0 || row >= worldRows ? -1 : row * worldCols + col
  }

  function gridNeighbors(i: number, visit: (next: number, distance: number) => void) {
    const x = i % worldCols, y = Math.floor(i / worldCols)
    for (const [dx, dy] of directions) {
      const col = x + dx, row = y + dy
      if (col >= 0 && col < worldCols && row >= 0 && row < worldRows) visit(row * worldCols + col, dx && dy ? Math.SQRT2 : 1)
    }
  }

  return { worldRows, worldHeight, worldWidth, centerX, centerY, left, top,
    right: left + worldWidth, bottom: top + worldHeight, gridPoint, gridIndex, gridNeighbors }
}

export type WorldGrid = ReturnType<typeof worldGrid>

export function minQueue() {
  const heap: { index: number, score: number }[] = []
  function push(index: number, score: number) {
    let i = heap.length
    const node = { index, score }
    heap.push(node)
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2)
      if (heap[parent].score <= score) break
      heap[i] = heap[parent]
      i = parent
    }
    heap[i] = node
  }
  function pop() {
    const result = heap[0]
    const last = heap.pop()!
    if (!heap.length) return result
    let i = 0
    while (2 * i + 1 < heap.length) {
      const left = 2 * i + 1, right = left + 1
      const child = right < heap.length && heap[right].score < heap[left].score ? right : left
      if (heap[child].score >= last.score) break
      heap[i] = heap[child]
      i = child
    }
    heap[i] = last
    return result
  }
  return { push, pop, get size() { return heap.length } }
}

export type Segment = { a: Point, b: Point, radius: number }

export function roadSamples(site: Point, { width, height }: { width: number, height: number }, pieces: readonly Segment[]) {
  return pieces.flatMap(({ a, b }) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 4))
    return Array.from({ length: steps + 1 }, (_, i) => ({
      x: a.x + (b.x - a.x) * i / steps - site.x, y: a.y + (b.y - a.y) * i / steps - site.y,
    }))
  }).filter(p => Math.abs(p.x) <= width / 2 + 256 && Math.abs(p.y) <= height / 2 + 256)
}

const stride = 16384
const key = (x: number, y: number) => x + y * stride

export function segmentIndex<T extends Segment>(pieces: readonly T[], apron: number, bucketSize = worldStep) {
  const bucket = (n: number) => Math.floor(n / bucketSize)
  const buckets = new Map<number, T[]>()
  const empty: T[] = []
  function add(piece: T) {
    const pad = piece.radius + apron
    const { a, b } = piece
    for (let y = bucket(Math.min(a.y, b.y) - pad); y <= bucket(Math.max(a.y, b.y) + pad); y++) {
      for (let x = bucket(Math.min(a.x, b.x) - pad); x <= bucket(Math.max(a.x, b.x) + pad); x++) {
        const id = key(x, y)
        const list = buckets.get(id)
        if (list) list.push(piece)
        else buckets.set(id, [piece])
      }
    }
  }
  for (const piece of pieces) add(piece)
  const find = (x: number, y: number): readonly T[] => buckets.get(key(bucket(x), bucket(y))) ?? empty
  find.add = add
  return find
}

export function segmentDepth(x: number, y: number, segments: readonly Segment[]) {
  let nearest = -Infinity
  const p = { x, y }
  for (const { a, b, radius } of segments) nearest = Math.max(nearest, radius - Math.sqrt(distanceToSegmentSquared(p, a, b)))
  return nearest
}
