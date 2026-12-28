import type { Point } from '../world.ts'
import type { Location } from './campaign.ts'
import { random } from '../random.ts'

type RoadPath = { a: Point, b: Point, via: Point }
export type Road<T extends Point = Location> = { a: T, b: T, via: Point, cost: number, barrier: boolean }
export function along({ a, b, via }: RoadPath, t: number) {
  const u = 1 - t
  return {
    x: u * u * a.x + 2 * t * u * via.x + t * t * b.x,
    y: u * u * a.y + 2 * t * u * via.y + t * t * b.y,
  }
}

export const ridge = .48
export const shore = -.46

export function survey<T extends Point & { seed: number }>(a: T, b: T, height: (x: number, y: number) => number, river: (x: number, y: number) => number, samples: number) {
  const roll = random(a.seed ^ b.seed)
  const dx = b.x - a.x, dy = b.y - a.y
  const cost = Math.hypot(dx, dy) / 150 + roll(100) / 100
  let best: Road<T> | undefined
  for (const bend of [(roll(31) - 15) / 100, -.38, .38]) {
    const via = { x: a.x + dx / 2 - bend * dy, y: a.y + dy / 2 + bend * dx }
    const route = { a, b, via, cost: cost + Math.abs(bend), barrier: false }
    for (let i = 2; i < samples - 1; i++) {
      const { x, y } = along(route, i / samples)
      const z = height(x, y)
      route.cost += .10 * Math.abs(z)
      if (z > ridge || z < shore) {
        route.barrier = true
        route.cost += 1.8 + Math.abs(z)
      }
      if (river(x, y) > -2) {
        route.barrier = true
        route.cost += 2.8
      }
    }
    if (!best || route.cost < best.cost) best = route
  }
  return best!
}
