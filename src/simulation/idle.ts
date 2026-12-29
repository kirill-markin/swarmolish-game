import type { Point } from '../world.ts'

export const idleRadius = 15
export const idlePace = .85
const walkTicks = 83

// Each walk ends at a point around the original post, never around the end of the last walk.
export function idleWalk(home: Point, id: number, tick: number): Point & { until: number } {
  const phase = tick + id * 37
  const angle = id * 2.4 + Math.floor(phase / walkTicks) * 2.1
  const distance = idleRadius - id % 7
  const until = tick + walkTicks - phase % walkTicks
  return { x: home.x + Math.cos(angle) * distance, y: home.y + Math.sin(angle) * distance, until }
}

export function idleStep(x: number, y: number, goal: Point, arrivalRadius: number): (Point & { length: number }) | undefined {
  const dx = goal.x - x, dy = goal.y - y
  const distance = Math.hypot(dx, dy)
  if (!distance || distance < arrivalRadius) return
  if (distance <= idlePace) return { x: goal.x, y: goal.y, length: distance }
  const pace = idlePace / distance
  return { x: x + dx * pace, y: y + dy * pace, length: idlePace }
}
