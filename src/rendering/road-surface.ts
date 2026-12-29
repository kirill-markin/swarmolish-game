import { mix } from '../generation/campaign-base.ts'
import type { RoadPiece } from '../generation/world-network.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { tone, type Grain } from './contour.ts'

const surfaces = {
  trail: { width: .5, variation: .30, wear: 1.8, colors: [0x827444, 0x9c884d, 0xad9256, 0xbba164, 0xcdb179] },
  dirt: { width: .76, variation: .20, wear: 2.4, colors: [0x795438, 0x996c43, 0xaf8050, 0xc59860, 0xd6ac75] },
  gravel: { width: .92, variation: .12, wear: 1.9, colors: [0x806349, 0x997d5c, 0xb59974, 0xc7ac86, 0xe0c69e] },
  paving: { width: 1, variation: .05, wear: 1.4, colors: [0x766658, 0x8e7c6a, 0xa59580, 0xb8a791, 0xd2c0a3] },
}

// Wear changes the painted edges. Keep the movement and bridge clearances independent.
export function roadColor(x: number, y: number, py: number, step: number, roads: readonly RoadPiece[],
  footpath: number, soil: number, broad: number, noise: Grain) {
  let nearest: RoadPiece | undefined
  let depth = footpath - 1.5
  let distance = 6 - footpath
  const p = { x, y }
  const reach = step >= 8 ? step * .84 : 8
  for (const piece of roads) {
    // The world index also serves tree clearance and returns many distant pieces.
    const { a, b } = piece
    const pad = piece.radius + reach
    if (x < Math.min(a.x, b.x) - pad || x > Math.max(a.x, b.x) + pad ||
      y < Math.min(a.y, b.y) - pad || y > Math.max(a.y, b.y) + pad) continue
    const d = Math.sqrt(distanceToSegmentSquared(p, a, b))
    const inside = piece.radius * surfaces[piece.surface].width - d
    if (inside <= depth) continue
    depth = inside
    nearest = piece
    distance = d
  }
  const surface = nearest?.surface ?? 'trail'
  const { colors, wear, variation } = surfaces[surface]
  if (step >= 8) return depth > -step * .84 ? colors[3] : undefined
  if (depth < -reach) return
  // Broad changes in width are shared by both sides. Smaller patches erode each edge independently.
  const radius = (depth + distance) * (1 + variation * Math.max(-1, Math.min(1, broad * 1.5)))
  const patch = noise(x / 39 + 29, py / 28)
  const grain = noise(x / 5, py / 4)
  const edge = radius - distance + wear * (patch * .65 + grain + soil)
  // The last footsteps and their verge disappear together in the empty clearing.
  if (surface === 'trail' && x > -62 && x < 12 && Math.abs(y) < 70 && edge + grain * 2 < (62 + x) * .1) return
  const texture = soil + grain * .52
  const light = 2.95 + patch * .46 + texture
  if (nearest?.surface === 'paving' && step < 4) {
    const stone = cobbleLight(nearest, x, y, distance / radius)
    // The outer stones keep their full silhouette. Only the mortar recedes into the ground.
    if (stone !== undefined || edge > 2.6) return tone(colors, light + ((stone ?? -1.5) - texture * .56) / step)
  } else if (edge > 0) {
    let shade = light - Math.max(0, 2.3 - edge) * .54
    if (surface === 'trail') {
      if (grain + soil > .95) return
    } else if (surface === 'dirt') {
      if (Math.abs(distance - 4.5 - patch) < 1.35) shade -= .86
      if (distance < 2 && patch + grain > .93) return
    } else if (surface === 'gravel') {
      shade += noise(Math.floor(x / 2), Math.floor(py / 2)) * .96
    }
    return tone(colors, shade)
  }
  if (edge > -3.5 - grain * 2) return 'verge'
}

// Bake a repeating strip once per worker on first use. Four staggered rows,
// with open sides and a wrapped length. Store the slope so light stays world-aligned.
const columns = 16, cellWidth = 32, cellHeight = 24
const stride = columns * cellWidth, halfHeight = 2.5 * cellHeight
let strip: Int8Array | undefined

function bakePaving() {
  const data = new Int8Array(stride * (2 * halfHeight + 1) * 3)
  for (let y = -halfHeight; y <= halfHeight; y++) {
    const v = y / cellHeight + 1.5
    for (let x = 0; x < stride; x++) {
      const u = x / cellWidth
      let closest = Infinity, second = Infinity
      let slopeU = 0, slopeV = 0, shade = 0
      for (let j = Math.max(0, Math.round(v) - 1); j <= Math.min(3, Math.round(v) + 1); j++) {
        const stagger = (j & 1) * .5
        const col = Math.round(u - stagger)
        for (let i = col - 1; i <= col + 1; i++) {
          const hash = mix(Math.imul(i & (columns - 1), 73856093) ^ Math.imul(j, 19349663))
          const du = u - i - stagger + ((hash & 255) - 128) / 576
          const dv = v - j + ((hash >>> 8 & 255) - 128) / 540
          const d = du * du + dv * dv + ((hash >>> 16 & 255) - 128) / 2048
          if (d < closest) {
            second = closest
            closest = d
            slopeU = du
            slopeV = dv
            shade = (hash >>> 24) / 256 - .5
          } else if (d < second) second = d
        }
      }
      if (closest > .315 || second - closest < .12) continue
      const k = ((y + halfHeight) * stride + x) * 3
      data[k] = Math.round(slopeU * 128)
      data[k + 1] = Math.round(slopeV * 128)
      // Reserve zero for gaps between stones.
      data[k + 2] = Math.round((1.45 + shade * .88 - closest * 1.4) * 64)
    }
  }
  return data
}

function cobbleLight({ a, b, offset }: Extract<RoadPiece, { surface: 'paving' }>, x: number, y: number, fraction: number) {
  const row = Math.round(fraction * 2 * cellHeight)
  if (row > halfHeight) return
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.sqrt(dx * dx + dy * dy)
  const tx = dx / length, ty = dy / length
  const along = (x - a.x) * tx + (y - a.y) * ty
  const across = (y - a.y) * tx - (x - a.x) * ty
  const column = Math.round((offset + Math.max(0, Math.min(length, along))) * cellWidth / 10) % stride
  const k = ((halfHeight + (across < 0 ? -row : row)) * stride + column) * 3
  const data = strip ??= bakePaving()
  if (!data[k + 2]) return
  const slope = data[k] * (tx + ty) + data[k + 1] * (tx - ty)
  return data[k + 2] / 64 - 1 - slope * (1.4 / 128)
}
