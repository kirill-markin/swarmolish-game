import type { Point } from '../world.ts'
import { turns } from './navigation.ts'

export const jamTicks = 30
const normalReach = 36

// A straight exchange needs no spare slot. Both soldiers must get closer to their own destination.
export function headOn(a: Point, goal: Point, b: Point, other: Point): boolean {
  const x = b.x - a.x, y = b.y - a.y
  if (x * x + y * y > normalReach ** 2) return false
  const forward = (goal.x - a.x) * x + (goal.y - a.y) * y
  const reverse = (b.x - other.x) * x + (b.y - other.y) * y
  return Math.min(forward, reverse) > (x * x + y * y) / 2
    && (goal.x - a.x) * (other.x - b.x) + (goal.y - a.y) * (other.y - b.y) < 0
}

export function clearCrossing(
  x: number, y: number, nx: number, ny: number, passable: (x: number, y: number) => boolean,
): boolean {
  if (!passable(nx, ny)) return false
  const dx = nx - x, dy = ny - y, length = Math.hypot(dx, dy)
  for (let step = 2; step < length; step += 3) {
    if (!passable(x + dx * step / length, y + dy * step / length)) return false
  }
  return true
}

// Probe one direction per retry. Reserve the exit before crossing so bodies never stack in a save.
export function squeeze(
  x: number, y: number, dx: number, dy: number, radius: number, distance: number, stalled: number,
  passable: (x: number, y: number) => boolean, blocker: (x: number, y: number) => number,
  exchange: (ally: number) => boolean,
): Point | undefined {
  let previous = -1
  const length = Math.hypot(dx, dy)
  // After three seconds, let larger bodies look up to four diameters ahead for a free exit.
  const limit = stalled < 3 * jamTicks ? normalReach : Math.max(normalReach, Math.min(2 * normalReach, 8 * radius))
  const reach = Math.min(distance, limit)
  if (!length || reach < radius) return
  const [cos, sin] = turns[Math.floor((stalled - jamTicks) / 12) % 5]
  const ux = (dx * cos - dy * sin) / length
  const uy = (dx * sin + dy * cos) / length
  for (let d = radius; d < reach + 4; d += 4) {
    const along = Math.min(d, reach)
    const nx = Math.fround(x + ux * along), ny = Math.fround(y + uy * along)
    const ally = blocker(nx, ny)
    if (ally >= 0) {
      if (ally !== previous && exchange(ally)) return
      previous = ally
      continue
    }
    if (!clearCrossing(x, y, nx, ny, passable)) return
    return { x: nx, y: ny }
  }
}
