import { center, tile, type Ground } from '../terrain.ts'
import { projection, type Level } from '../world.ts'
import { random } from './pixels.ts'

function mix(a: number, b: number, fraction: number) {
  return a + (b - a) * fraction
}

function interpolate(x: number, y: number, sample: (x: number, y: number) => number) {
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

// Interpolate signed distances between cell centers. The zero contour rounds
// corners while keeping the visible boundary between open and blocked centers.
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

export function tone(palette: number[], value: number) {
  return palette[Math.max(0, Math.min(palette.length - 1, Math.floor(value)))]
}

export function paint(image: ImageData, x: number, y: number, color: number) {
  const i = 4 * (y * image.width + x)
  image.data[i] = color >> 16
  image.data[i + 1] = color >> 8 & 255
  image.data[i + 2] = color & 255
  image.data[i + 3] = 255
}
