import { radius, type Brush, type Level, type Point } from '../world.ts'

const interval = radius * 2 + 0.25

export function createStroke(spawn: (point: Point) => void, level?: Level) {
  let last: Point | null = null
  let remaining = interval
  let held = 0

  function sample(point: Brush): void {
    if (point.type === 'down') {
      last = point
      held = 0
      remaining = interval
      spawn(point)
      return
    }
    if (!last) return
    const dx = point.x - last.x
    const dy = point.y - last.y
    const length = Math.hypot(dx, dy)
    if (length) held = 0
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
    hold() {
      if (!last) return
      spawn(last)
      if (!level?.abilities?.has('reserves')) return
      held++
      for (let lane = 1; lane <= 2 && held >= lane * 15; lane++) {
        for (const sign of [-1, 1]) {
          const x = last.x + sign * lane * interval
          if (Math.abs(x) <= level.width / 2 - radius) spawn({ x, y: last.y })
        }
      }
    },
  }
}
