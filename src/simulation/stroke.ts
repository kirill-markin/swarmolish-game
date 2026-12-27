import { troopSpacing, type Brush, type Point } from '../world.ts'

export function createStroke(spawn: (point: Point) => void) {
  let last: Point | null = null
  let remaining = troopSpacing

  function sample(point: Brush): void {
    if (point.type === 'down') {
      last = point
      remaining = troopSpacing
      spawn(point)
      return
    }
    if (!last) return
    const dx = point.x - last.x
    const dy = point.y - last.y
    const length = Math.hypot(dx, dy)
    while (remaining <= length) {
      spawn({ x: last.x + dx * remaining / length, y: last.y + dy * remaining / length })
      remaining += troopSpacing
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
