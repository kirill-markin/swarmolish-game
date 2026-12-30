import { worldStep } from '../generation/world-grid.ts'
import { unitInterval, type WorldRelief } from '../generation/world-relief.ts'
import { projection } from '../world.ts'
import { tone, type Grain } from './contour.ts'
import { waterColor } from './relief.ts'

const pitch = worldStep * 4
const sea = [0x142f4b, 0x193d58, 0x1e4f6b, 0x236481, 0x287d97, 0x398f9e, 0x55aaa8, 0x87cdc0]
const deep = [0x09182f, 0x0b1d36, 0x0e233e, 0x112946, 0x142f4b, 0x163652, 0x193d58, 0x1b4661, 0x1e4f6b]

// A coarse distance transform keeps even flat ocean floors darker far from shore.
// The extra border lets both sweeps read their diagonal neighbors at the edges.
function offshore({ grid, elevation }: WorldRelief) {
  const cols = grid.worldWidth / pitch + 1, rows = grid.worldHeight / pitch + 1
  const stride = cols + 2
  const distance = new Float32Array(stride * (rows + 2)).fill(Infinity)
  const index = (i: number, j: number) => (j + 1) * stride + i + 1
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (elevation(grid.left + i * pitch, grid.top + j * pitch) >= 0) distance[index(i, j)] = 0
  }
  for (const dir of [1, -1]) {
    const row = dir * stride
    for (let j = dir > 0 ? 0 : rows - 1; j >= 0 && j < rows; j += dir) {
      for (let i = dir > 0 ? 0 : cols - 1; i >= 0 && i < cols; i += dir) {
        const k = index(i, j)
        distance[k] = Math.min(distance[k], 1 + Math.min(distance[k - dir], distance[k - row]),
          Math.SQRT2 + Math.min(distance[k - row - 1], distance[k - row + 1]))
      }
    }
  }
  return (x: number, y: number) => {
    const u = (x - grid.left) / pitch, v = (y - grid.top) / pitch
    const i = Math.floor(u), j = Math.floor(v), k = index(i, j)
    const a = distance[k] + (distance[k + 1] - distance[k]) * (u - i)
    const b = distance[k + stride] + (distance[k + stride + 1] - distance[k + stride]) * (u - i)
    return a + (b - a) * (v - j)
  }
}

function seabed(x: number, y: number, noise: Grain) {
  const basin = noise((x + y * .4) / 8700, (y - x * .4) / 6900)
  const fold = noise((x - y) / 6800, (x + y) / 3200 + basin * 2) + .32 * noise(x / 1420, y / 1270)
  return 1.8 * basin + 1.7 * fold
}

function offshoreLight(edge: number, reliefLight: number) {
  return 1.6 - .65 * unitInterval(-edge / 32000) + .85 * reliefLight
}

export function outerOcean(x: number, y: number, edge: number, noise: Grain) {
  return tone(deep, offshoreLight(edge, seabed(x, y, noise)))
}

export function oceanPainter(relief: WorldRelief, noise: Grain) {
  const { left, right, top, bottom } = relief.grid
  let distance: ReturnType<typeof offshore> | undefined
  function floor(x: number, y: number, depth: number, ripple: number) {
    const edge = Math.min(x - left, right - x, y - top, bottom - y)
    const reliefLight = seabed(x, y, noise) + ripple
    const outer = offshoreLight(edge, reliefLight)
    if (edge <= 0) return tone(deep, outer)
    distance ??= offshore(relief)
    const reach = distance(x, y)
    const light = 6.2 - 2.4 * unitInterval((depth - 200) / 900) - 2.5 * unitInterval(reach / 8) + reliefLight
    return tone(deep, outer + (light - outer) * unitInterval(edge / 5400))
  }

  return (x: number, py: number, z: number, wet: number, slope: number, step: number) => {
    const depth = Math.min(-z, wet)
    const ripple = step <= 16 && (step > 2 || depth > 100)
      ? noise(x / 56, py / 8) * .81 + noise(x / 136, py / 40) * .55 : 0
    if (depth >= 400) return floor(x, py / projection, depth, ripple)
    const shallow = Math.min(6.1, Math.sqrt(wet) / (z < 0 ? 3.9 : 2.7))
    const surface = step <= 2 ? waterColor(x, py, wet * .91, slope, noise)
      : tone(sea, 2.45 + 5.2 * Math.exp(-wet / (11 + step * .69)) + ripple
        - Math.max(0, -slope) * .75 - Math.max(0, shallow - 4.2))
    if (depth <= 100) return surface
    const seabed = floor(x, py / projection, depth, ripple)
    const t = (depth - 100) / 300
    const channel = (shift: number) => Math.round((surface >> shift & 255) * (1 - t) + (seabed >> shift & 255) * t)
    return channel(16) << 16 | channel(8) << 8 | channel(0)
  }
}
