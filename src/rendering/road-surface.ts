import type { RoadPiece, RoadSurface } from '../generation/world-network.ts'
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
  let surface: RoadSurface = 'trail'
  let depth = footpath - 1.5
  let distance = 6 - footpath
  const p = { x, y }
  for (const piece of roads) {
    const d = Math.sqrt(distanceToSegmentSquared(p, piece.a, piece.b))
    const inside = piece.radius * surfaces[piece.surface].width - d
    if (inside <= depth) continue
    depth = inside
    surface = piece.surface
    distance = d
  }
  const { colors, wear } = surfaces[surface]
  if (step >= 8) return depth > -step * .84 ? colors[3] : undefined
  if (depth < -6) return
  const patch = noise(x / 39 + 29, py / 28)
  const grain = noise(x / 5, py / 4)
  const edge = depth + wear * (patch + grain * .62 + soil * .85)
  if (edge < 0) return
  let light = 2.95 + patch * .46 + soil + grain * .52 - Math.max(0, 2.3 - edge) * .54
  if (surface === 'trail') {
    // The last footsteps disappear into grass in the empty clearing.
    if (x > -62 && x < 12 && Math.abs(y) < 70 && edge + grain * 2 < (62 + x) * .1) return
    if (grain + soil > .95) return
  } else if (surface === 'dirt') {
    if (Math.abs(distance - 4.5 - patch) < 1.35) light -= .86
    if (distance < 2 && patch + grain > .93) return
  } else if (surface === 'gravel') {
    light += noise(Math.floor(x / 2), Math.floor(py / 2)) * .96
  } else {
    const row = Math.floor(py / 4)
    const col = Math.floor((x + row * 4) / 8)
    light += noise(col, row) * .83
    if (py === row * 4 || x + row * 4 === col * 8) light -= .93
  }
  return tone(colors, light)
}
