import { pursuitRadius } from './world-core.ts'
import type { Point } from './world.ts'

// Probe tightly around a displaced soldier first. Widen ring spacing in dense crowds
// so every soldier needn't rescan the entire occupied area of a city.
export function closestOpenPoint(point: Point, radius: number, clear: (x: number, y: number) => boolean): Point | undefined {
  if (clear(point.x, point.y)) return point
  const step = Math.max(radius, 1)
  for (let distance = step, ring = 1; distance <= pursuitRadius; distance += Math.max(step, distance / 6), ring++) {
    const samples = Math.min(32, 8 * ring)
    for (let i = 0; i < samples; i++) {
      const angle = (i + (ring % 2) / 2) * 2 * Math.PI / samples
      const x = Math.fround(point.x + Math.cos(angle) * distance)
      const y = Math.fround(point.y + Math.sin(angle) * distance)
      if (clear(x, y)) return { x, y }
    }
  }
}
