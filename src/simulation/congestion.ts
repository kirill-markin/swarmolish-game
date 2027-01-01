import type { Point } from '../world.ts'
import { turns } from './navigation.ts'

export const jamTicks = 30

// Probe one direction per retry. Reserve the exit before crossing so bodies never stack in a save.
export function squeeze(
  x: number, y: number, dx: number, dy: number, radius: number, distance: number, stalled: number,
  passable: (x: number, y: number) => boolean, vacant: (x: number, y: number) => boolean,
): Point | undefined {
  const length = Math.hypot(dx, dy)
  const reach = Math.min(distance, 36)
  if (!length || reach < radius) return
  const [cos, sin] = turns[Math.floor((stalled - jamTicks) / 12) % 5]
  const ux = (dx * cos - dy * sin) / length
  const uy = (dx * sin + dy * cos) / length
  for (let d = radius; d < reach + 4; d += 4) {
    const along = Math.min(d, reach)
    const nx = Math.fround(x + ux * along), ny = Math.fround(y + uy * along)
    if (!vacant(nx, ny)) continue
    if (!passable(nx, ny)) return
    for (let step = 2; step < along; step += 3) {
      if (!passable(x + ux * step, y + uy * step)) return
    }
    return { x: nx, y: ny }
  }
}
