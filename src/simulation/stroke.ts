import { troopSpacing } from '../world-core.ts'
import type { Brush, Level, Point } from '../world.ts'

export type StrokeSample = Brush & { suppressHold?: true }
export type SpawnPoint = Point & { automatic?: 'hold' | 'reserve' }

export function createStroke(spawn: (point: SpawnPoint) => void, level?: Level) {
  let erase: ((point: Point) => void) | undefined
  let last: Point | null = null
  let remaining = troopSpacing
  let held = 0
  let suppressed = false

  function sample(point: StrokeSample): void {
    suppressed = !!point.suppressHold
    const apply = erase ?? spawn
    if (point.type === 'down') {
      last = point
      held = 0
      remaining = troopSpacing
      apply(point)
      return
    }
    if (!last) return
    const dx = point.x - last.x
    const dy = point.y - last.y
    const length = Math.hypot(dx, dy)
    if (length) held = 0
    while (remaining <= length) {
      apply({ x: last.x + dx * remaining / length, y: last.y + dy * remaining / length })
      remaining += troopSpacing
    }
    remaining -= length
    if (erase && point.type === 'up') erase(point)
    last = point.type === 'up' ? null : point
  }

  return {
    sample,
    setEraser(tool: typeof erase) {
      if (erase !== tool) held = 0
      erase = tool
    },
    stop() { last = null },
    suppressHold() { suppressed = true },
    hold() {
      if (!last || suppressed) return
      if (erase) return erase(last)
      spawn({ x: last.x, y: last.y, automatic: 'hold' })
      if (!level?.abilities?.has('reserves')) return
      held++
      for (let lane = 1; lane <= 2 && held >= lane * 15; lane++) {
        for (const sign of [-1, 1]) {
          const x = last.x + sign * lane * troopSpacing
          spawn({ x, y: last.y, automatic: 'reserve' })
        }
      }
    },
  }
}
