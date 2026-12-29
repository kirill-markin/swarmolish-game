import type { View } from '../world.ts'
import type { HillColumn } from './relief.ts'
import { tileKey, tileStep, worldTileApron } from './atlas-tiles.ts'

// Only retain solid interiors. A local offset fits in 16 bits even near the poles.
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
      packed[j * resolution + i] = base - top
    }
  }
  return packed
}

export type TerrainDepth = (x: number, y: number, w: number, h: number, feet: number) => Path2D | undefined

// Sample only tile interiors. Neighboring aprons contain the same pixels and would
// cancel each other out in the even-odd clip. All coordinates are projected world pixels.
export function terrainDepth(cache: ReadonlyMap<string, { depth?: Int16Array }>, size: number): TerrainDepth {
  const step = Math.max(1, tileStep(size))
  const stride = size / step
  return (x, y, w, h, feet) => {
    let path: Path2D | undefined
    const right = x + w, bottom = y + h
    for (let top = Math.floor(y / size) * size; top < bottom; top += size) {
      const threshold = Math.max(empty, feet - top)
      for (let left = Math.floor(x / size) * size; left < right; left += size) {
        const depth = cache.get(tileKey({ left, top, size }))?.depth
        if (!depth) continue
        const first = Math.max(0, Math.floor((x - left) / step))
        const last = Math.min(stride, Math.ceil((right - left) / step))
        const end = Math.min(stride, Math.ceil((bottom - top) / step))
        for (let j = Math.max(0, Math.floor((y - top) / step)); j < end; j++) {
          const row = j * stride
          for (let i = first; i < last;) {
            if (depth[row + i] <= threshold) {
              i++
              continue
            }
            const start = i++
            while (i < last && depth[row + i] > threshold) i++
            if (!path) {
              path = new Path2D()
              path.rect(x, y, w, h)
            }
            const a = Math.max(x, left + start * step), b = Math.max(y, top + j * step)
            path.rect(a, b, Math.min(right, left + i * step) - a, Math.min(bottom, top + (j + 1) * step) - b)
          }
        }
      }
    }
    return path
  }
}

const strips = new WeakMap<Int16Array, HillColumn[]>()
function tileColumns(depth: Int16Array, step: number) {
  const cached = strips.get(depth)
  if (cached) return cached
  const stride = Math.sqrt(depth.length)
  const result: HillColumn[] = []
  for (let col = 0; col < stride; col++) {
    for (let row = 0; row < stride;) {
      const base = depth[row * stride + col]
      const top = row++ * step
      if (base === empty) continue
      while (row < stride && depth[row * stride + col] === base) row++
      result.push({ x: col * step, top, bottom: row * step, base })
    }
  }
  strips.set(depth, result)
  return result
}

// Turn the atlas depth outside the painted district into the same depth strips as the battle hills.
export function approachDepth(cache: ReadonlyMap<string, { depth?: Int16Array }>, size: number,
  x: number, y: number, frame: View, district: Pick<View, 'cx' | 'cy'>) {
  const columns: HillColumn[] = []
  const step = Math.max(1, tileStep(size))
  const west = x - frame.cx, north = y - frame.cy
  for (let top = Math.floor(north / size) * size; top < north + frame.h; top += size) {
    for (let left = Math.floor(west / size) * size; left < west + frame.w; left += size) {
      const depth = cache.get(tileKey({ left, top, size }))?.depth
      if (!depth) continue
      for (const strip of tileColumns(depth, step)) {
        const dx = left + strip.x - x, dy = top - y
        const start = dy + strip.top, bottom = dy + strip.bottom
        if (Math.abs(dx) < district.cx - 64 && start > 64 - district.cy && bottom < district.cy - 64) continue
        for (let i = 0; i < step; i++) columns.push({ x: dx + i, top: start, bottom, base: dy + strip.base })
      }
    }
  }
  return columns
}
