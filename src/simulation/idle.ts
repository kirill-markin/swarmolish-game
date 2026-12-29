import type { Point } from '../world.ts'

export const idleRadius = 15
export const idlePace = .85

// Each walk ends at a point around the original post, never around the end of the last walk.
export function idleWalk(home: Point, id: number, tick: number): Point {
  const phase = tick + id * 37
  const angle = id * 2.4 + Math.floor(phase / 83) * 2.1
  const distance = idleRadius - id % 7
  return { x: home.x + Math.cos(angle) * distance, y: home.y + Math.sin(angle) * distance }
}
