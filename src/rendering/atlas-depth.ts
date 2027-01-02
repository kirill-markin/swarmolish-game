import type { GroundPoint } from '../input/inspect-ground.ts'
import { projection } from '../world-core.ts'
import type { Point, View } from '../world.ts'
import { tileKey, tileStep, worldTileApron } from './atlas-tiles.ts'
import { sculptureTile, treeTile } from './landscape-layout.ts'
import type { Settlement } from './settlement-art.ts'

// The largest battle tile spans 1024 world pixels. Tile-relative quarters
// retain the finest sprite grid and leave room for foothills outside the tile.
export const depthScale = 4
const empty = -32768
export function packDepth(depth: Float32Array, top: number, resolution: number) {
  const stride = resolution + 2 * worldTileApron
  let packed: Int16Array | undefined
  for (let j = 0; j < resolution; j++) {
    const row = (j + worldTileApron) * stride + worldTileApron
    for (let i = 0; i < resolution; i++) {
      const base = depth[row + i]
      if (base === -Infinity) continue
      packed ??= new Int16Array(resolution * resolution).fill(empty)
      packed[j * resolution + i] = Math.round((base - top) * depthScale)
    }
  }
  return packed
}

export type TerrainDepth = (x: number, y: number, w: number, h: number, feet: number, offsets?: Float32Array, strip?: number) => Path2D | undefined

// Trace a crown or peak to its visible ground contact on the same grid used by WebGL.
type ContactTile = { depth?: Int16Array, art?: readonly { layout: Settlement }[] }

export function terrainContact(cache: ReadonlyMap<string, ContactTile>, size: number, point: Point): GroundPoint {
  const { x, y } = point
  const py = y * projection
  const left = Math.floor(x / size) * size, top = Math.floor(py / size) * size
  const tile = cache.get(tileKey({ left, top, size }))
  if (!tile?.depth) return point
  const step = Math.max(1, tileStep(size))
  const base = tile.depth[Math.floor((py - top) / step) * (size / step) + Math.floor((x - left) / step)]
  if (base === empty) return point
  const root = (top + base / depthScale) / projection
  for (const { layout } of tile.art ?? []) {
    for (const item of layout.ornaments ?? []) {
      const sculpture = item.species === 'sculpture'
      const radius = (sculpture ? sculptureTile.width : treeTile.width) / 2
      const tolerance = sculpture ? (sculptureTile.height - sculptureTile.top) / projection : .25
      if (Math.abs(layout.x + item.x - x) <= radius && Math.abs(layout.y + item.y - root) <= tolerance) {
        return { x, y: root, raised: { species: item.species, variant: item.variant } }
      }
    }
  }
  return { x, y: root, raised: true }
}

// Sample only tile interiors. Neighboring aprons contain the same pixels and would
// cancel each other out in the even-odd clip. All coordinates are projected world pixels.
export function terrainDepth(cache: ReadonlyMap<string, { depth?: Int16Array }>, size: number): TerrainDepth {
  const step = Math.max(1, tileStep(size))
  const stride = size / step
  return (x, y, w, h, feet, offsets, strip) => {
    let path: Path2D | undefined
    const right = x + w, bottom = y + h
    for (let top = Math.floor(y / size) * size; top < bottom; top += size) {
      const threshold = Math.max(empty, (feet - top) * depthScale)
      for (let left = Math.floor(x / size) * size; left < right; left += size) {
        const depth = cache.get(tileKey({ left, top, size }))?.depth
        if (!depth) continue
        const from = Math.max(0, x - left), to = Math.min(size, right - left)
        const first = Math.floor(from / step), last = Math.ceil(to / step)
        const end = Math.min(stride, Math.ceil((bottom - top) / step))
        const origin = left - x + (strip ?? 0)
        for (let j = Math.max(0, Math.floor((y - top) / step)); j < end; j++) {
          const row = j * stride
          let start = -1
          for (let i = first; i <= last; i++) {
            const base = i < last ? depth[row + i] : empty
            if (base === empty && start < 0) continue
            // Only a solid terrain cell can straddle both sides of a sloping foundation.
            const col = Math.max(from, i * step)
            const limit = offsets && base !== empty ? Math.min(to, (i + 1) * step) : col + 1
            for (let k = col; k < limit; k++) {
              if (base !== empty && base > threshold + (offsets ? offsets[origin + k] * depthScale : 0)) {
                if (start < 0) start = k
                continue
              }
              if (start < 0) continue
              if (!path) {
                path = new Path2D()
                path.rect(x, y, w, h)
              }
              const b = Math.max(y, top + j * step)
              path.rect(left + start, b, Math.min(to, k) - start, Math.min(bottom, top + (j + 1) * step) - b)
              start = -1
            }
          }
        }
      }
    }
    return path
  }
}

const strips = new WeakMap<Int16Array, Int16Array>()
function tileColumns(depth: Int16Array, step: number) {
  const cached = strips.get(depth)
  if (cached) return cached
  const stride = Math.sqrt(depth.length)
  const runs: number[] = []
  for (let col = 0; col < stride; col++) {
    for (let row = 0; row < stride;) {
      const base = depth[row * stride + col]
      const top = row++ * step
      if (base === empty) continue
      while (row < stride && depth[row * stride + col] === base) row++
      runs.push(col * step, top, row * step, base)
    }
  }
  const result = Int16Array.from(runs)
  strips.set(depth, result)
  return result
}

// Build the same eight-float instances for picking and WebGL, relative to the snapped canvas.
export function approachDepth(cache: ReadonlyMap<string, { depth?: Int16Array }>, size: number,
  x: number, y: number, frame: View) {
  const tiles: { dx: number, dy: number, runs: Int16Array }[] = []
  const step = Math.max(1, tileStep(size))
  const west = x - frame.cx, north = y - frame.cy
  let capacity = 0
  for (let top = Math.floor(north / size) * size; top < north + frame.h; top += size) {
    for (let left = Math.floor(west / size) * size; left < west + frame.w; left += size) {
      const depth = cache.get(tileKey({ left, top, size }))?.depth
      if (!depth) continue
      const runs = tileColumns(depth, step)
      tiles.push({ dx: left - west, dy: top - north, runs })
      capacity += runs.length * 2
    }
  }
  const instances = new Float32Array(capacity)
  let used = 0
  for (const { dx, dy, runs } of tiles) {
    for (let i = 0; i < runs.length; i += 4) {
      const left = dx + runs[i], top = dy + runs[i + 1], bottom = dy + runs[i + 2]
      if (left + step <= 0 || left >= frame.w || bottom <= 0 || top >= frame.h) continue
      instances[used] = left
      instances[used + 1] = top
      instances[used + 4] = step
      instances[used + 5] = bottom - top
      instances[used + 6] = dy + runs[i + 3] / depthScale
      used += 8
    }
  }
  return instances.subarray(0, used)
}
