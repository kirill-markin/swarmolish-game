import { mix } from '../generation/campaign-base.ts'
import type { RoadPiece } from '../generation/world-network.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { tone, type Grain } from './contour.ts'

const surfaces = {
  trail: { width: .5, wear: 2.4, colors: [0x827444, 0x9c884d, 0xad9256, 0xbba164, 0xcdb179] },
  dirt: { width: .76, wear: 2.8, colors: [0x795438, 0x996c43, 0xaf8050, 0xc59860, 0xd6ac75] },
  gravel: { width: .92, wear: 1.8, colors: [0x806349, 0x997d5c, 0xb59974, 0xc7ac86, 0xe0c69e] },
  paving: { width: 1, wear: 1.35, colors: [0x766658, 0x8e7c6a, 0xa59580, 0xb8a791, 0xd2c0a3] },
}

// Wear changes the painted edges. Keep the movement and bridge clearances independent.
export function roadColor(x: number, y: number, py: number, step: number, roads: readonly RoadPiece[],
  footpath: number, soil: number, noise: Grain) {
  let nearest: RoadPiece | undefined
  let depth = footpath - 1.5
  let distance = 6 - footpath
  const p = { x, y }
  for (const piece of roads) {
    const d = Math.sqrt(distanceToSegmentSquared(p, piece.a, piece.b))
    const inside = piece.radius * surfaces[piece.surface].width - d
    if (inside <= depth) continue
    depth = inside
    nearest = piece
    distance = d
  }
  const surface = nearest?.surface ?? 'trail'
  const { colors, wear } = surfaces[surface]
  if (step >= 8) return depth > -step * .84 ? colors[3] : undefined
  if (depth < -6) return
  const patch = noise(x / 39 + 29, py / 28)
  const grain = noise(x / 5, py / 4)
  const edge = depth + wear * (patch + grain * .62 + soil * .85)
  if (edge < 0) return
  const texture = soil + grain * .52
  let light = 2.95 + patch * .46 + texture - Math.max(0, 2.3 - edge) * .54
  if (nearest?.surface === 'paving') {
    if (step < 4) light += (cobbleLight(nearest, x, y, distance) - texture * .56) / step
  } else if (surface === 'trail') {
    // The last footsteps disappear into grass in the empty clearing.
    if (x > -62 && x < 12 && Math.abs(y) < 70 && edge + grain * 2 < (62 + x) * .1) return
    if (grain + soil > .95) return
  } else if (surface === 'dirt') {
    if (Math.abs(distance - 4.5 - patch) < 1.35) light -= .86
    if (distance < 2 && patch + grain > .93) return
  } else if (surface === 'gravel') {
    light += noise(Math.floor(x / 2), Math.floor(py / 2)) * .96
  }
  return tone(colors, light)
}

// Work in the road's ground plane. The offset keeps the pattern continuous
// when a battle crop or an atlas tile starts partway along the route.
function cobbleLight({ a, b, offset }: Extract<RoadPiece, { surface: 'paving' }>, x: number, y: number, distance: number) {
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.sqrt(dx * dx + dy * dy)
  const tx = dx / length, ty = dy / length
  const along = (x - a.x) * tx + (y - a.y) * ty
  const across = (y - a.y) * tx - (x - a.x) * ty
  const u = (offset + Math.max(0, Math.min(length, along))) / 10
  const v = (across < 0 ? -distance : distance) / 7.5
  // A staggered lattice gives each stone a distinct center, radius and color.
  const row = Math.round(v)
  let closest = Infinity, second = Infinity
  let east = 0, south = 0, shade = 0
  for (let j = row - 1; j <= row + 1; j++) {
    const stagger = (j & 1) * .5
    const col = Math.round(u - stagger)
    for (let i = col - 1; i <= col + 1; i++) {
      const hash = mix(Math.imul(i, 73856093) ^ Math.imul(j, 19349663))
      const du = u - i - stagger + ((hash & 255) - 128) / 576
      const dv = v - j + ((hash >>> 8 & 255) - 128) / 640
      const d = du * du + dv * dv + ((hash >>> 16 & 255) - 128) / 2048
      if (d < closest) {
        second = closest
        closest = d
        east = du * tx - dv * ty
        south = du * ty + dv * tx
        shade = (hash >>> 24) / 256 - .5
      } else if (d < second) second = d
    }
  }
  // Clip each rounded crown against its neighbors, leaving narrow dark joints.
  if (closest > .315 || second - closest < .12) return -1.5
  return .45 + shade * .88 - (east + south) * 1.4 - closest * 1.4
}
