import { projection } from '../world-core.ts'
import { tile, troopFrames } from './troop.ts'
import { gateY, wallTile } from './rampart.ts'

export const archerY = gateY + wallTile
export const arrowY = archerY + troopFrames * tile
export const arrowSize = 16

// Keep the 2:1 ground axes exact among the 16 screen bearings. Airborne
// shafts also need steep bearings for the rising and falling parts of an arc.
const diagonal = Math.atan(projection)
const quadrant = [0, diagonal, Math.PI / 4, Math.PI / 2 - diagonal]
const axisLimit = Math.tan(diagonal / 2)
const diagonalLimit = Math.tan((diagonal + Math.PI / 4) / 2)

export function shotAngle(i: number) {
  return Math.floor(i / 4) * Math.PI / 2 + quadrant[i % 4]
}

// Compare slopes at the angular midpoints without per-shot trigonometry.
export function shotDirection(dx: number, dy: number) {
  const x = Math.abs(dx), y = Math.abs(dy)
  const major = Math.max(x, y), minor = Math.min(x, y)
  const step = minor <= major * axisLimit ? 0 : minor <= major * diagonalLimit ? 1 : 2
  const first = x >= y ? step : 4 - step
  const half = dx < 0 ? 8 - first : first
  return dy < 0 ? (16 - half) % 16 : half
}
