import { radius, type Brush, type Point } from '../world.ts'

const interval = radius * 2 + 0.25

export function createStroke(spawn: (point: Point) => void) {
  let last: Point | null = null
  let remaining = interval

  function sample(point: Brush): void {
    if (point.type === 'down') {
      last = point
      remaining = interval
      spawn(point)
      return
    }
    if (!last) return
    const dx = point.x - last.x
    const dy = point.y - last.y
    const length = Math.hypot(dx, dy)
    while (remaining <= length) {
      spawn({ x: last.x + dx * remaining / length, y: last.y + dy * remaining / length })
      remaining += interval
    }
    remaining -= length
    last = point.type === 'up' ? null : point
  }

  return {
    sample,
    stop() { last = null },
    hold() { if (last) spawn(last) },
  }
}
