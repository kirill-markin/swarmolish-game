import { mix } from '../generation/campaign-base.ts'
import type { Point } from '../world.ts'

export const idleRadius = 15
export const idlePace = .85
// Guards keep the original post schedule so an idle pause cannot change a siege route.
export const postTicks = 83
const walkTicks = (id: number) => 133 + mix(id) % 72

// Reserve the start and end of each outing for walking and getting back on foot.
export function restPose(id: number, tick: number, still: number, duration = walkTicks(id)): 'sit' | 'lie' | undefined {
  const onPost = duration === postTicks
  const settle = onPost ? 9 : 18
  if (still < settle) return
  const phase = tick + id * 37
  const choice = mix(Math.imul(id, 379) + Math.floor(phase / duration))
  const time = phase % duration
  const start = onPost ? 24 + choice % 9 : 48 + choice % 17
  if (choice % 3 === 0 || time < start || time >= duration - 6) return
  const sitting = Math.min(still - settle, time - start)
  return choice % 3 === 2 && sitting >= settle && time < duration - 14 ? 'lie' : 'sit'
}

// Each walk ends at a point around the original post, never around the end of the last walk.
export function idleWalk(home: Point, id: number, tick: number, duration = walkTicks(id)): Point & { until: number } {
  const phase = tick + id * 37
  const angle = id * 2.4 + Math.floor(phase / duration) * 2.1
  const distance = idleRadius - id % 7
  const until = tick + duration - phase % duration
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
