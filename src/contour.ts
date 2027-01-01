import { random } from './random.ts'
import { ground } from './content/ground.ts'
import { center, tile, type Ground } from './terrain.ts'
import { projection } from './world-core.ts'
import type { Level } from './world.ts'

function mix(a: number, b: number, fraction: number) {
  return a + (b - a) * fraction
}

export function interpolate(x: number, y: number, sample: (x: number, y: number) => number) {
  const i = Math.floor(x), j = Math.floor(y)
  return mix(mix(sample(i, j), sample(i + 1, j), x - i),
    mix(sample(i, j + 1), sample(i + 1, j + 1), x - i), y - j)
}

export function grain(seed: number) {
  const roll = random(seed)
  const values = Float32Array.from({ length: 256 ** 2 }, () => roll(256) / 128 - 1)
  const at = (x: number, y: number) => values[(y & 255) * 256 + (x & 255)]
  return (x: number, y: number) => interpolate(x, y, at)
}
export type Grain = ReturnType<typeof grain>

export function contour(level: Level, kinds: Ground[]) {
  const { width, height, terrain } = level
  const cols = width / tile, rows = height / tile
  const mask = terrain!.cells.map(cell => kinds.includes(cell))
  const inside = (x: number, y: number) => x >= 0 && x < cols && y >= 0 && y < rows && mask[y * cols + x]
  let left = width, right = -width, top = height, bottom = -height
  const distances = mask.map((filled, i) => {
    const x = i % cols, y = Math.floor(i / cols)
    if (filled) {
      const p = center(level, i)
      left = Math.min(left, p.x - tile)
      right = Math.max(right, p.x + tile)
      top = Math.min(top, Math.floor((p.y - tile) * projection))
      bottom = Math.max(bottom, Math.ceil((p.y + tile) * projection))
    }
    const reach = filled ? 7 : 2
    let nearest = reach * reach
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const d = dx * dx + dy * dy
        if (d < nearest && inside(x + dx, y + dy) !== filled) nearest = d
      }
    }
    return (Math.sqrt(nearest) - 0.5) * tile * (filled ? 1 : -1)
  })
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= cols || y >= rows ? -tile / 2 : distances[y * cols + x]
  const depth = (x: number, y: number) =>
    interpolate((x + width / 2) / tile - 0.5, (y / projection + height / 2) / tile - 0.5, at)
  return { left, right, top, bottom, depth }
}

export const rise = 14
export const lip = 3

export function hillContour(level: Level) {
  const hill = contour(level, [ground.high, ground.cliff])
  const ramp = contour(level, [ground.slope])
  const depth = (x: number, y: number) =>
    Math.max(hill.depth(x, y), Math.min(hill.depth(x, y + rise), -ramp.depth(x, y + rise / 2)))
  // Only the near face and the tapered sides expose rock.
  const faceWidth = (x: number, y: number) => Math.max(0, 10 + (depth(x, y - rise) - depth(x, y + rise)) / 2)
  return { ...hill, top: hill.top - rise, depth, footprint: hill.depth, ramp, faceWidth }
}
