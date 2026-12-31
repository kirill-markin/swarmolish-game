import { troopSpacing } from '../world-core.ts'
import type { Brush, Level, Point } from '../world.ts'

export type StrokeSample = Brush & { suppressHold?: true }
export type SpawnPoint = Point & { automatic?: 'hold' | 'flank' }

export function brushSpread(abilities: Level['abilities'], radius: number): number {
  return abilities?.has('wideBrush') ? Math.max(troopSpacing, 2 * radius + .25) : 0
}

export function createStroke(spawn: (point: SpawnPoint) => void, spread?: () => number) {
  let erase: ((point: Point) => void) | undefined
  let last: Point | null = null
  let remaining = troopSpacing
  let suppressed = false

  function sample(point: StrokeSample): void {
    suppressed = !!point.suppressHold
    const apply = erase ?? spawn
    if (point.type === 'down') {
      last = point
      remaining = erase ? troopSpacing : spread?.() || troopSpacing
      apply(point)
      return
    }
    if (!last) return
    const dx = point.x - last.x
    const dy = point.y - last.y
    const length = Math.hypot(dx, dy)
    const width = erase || !length ? 0 : spread?.() ?? 0
    const offsetX = width && -dy * width / length, offsetY = width && dx * width / length
    while (remaining <= length) {
      const x = last.x + dx * remaining / length, y = last.y + dy * remaining / length
      apply({ x, y })
      if (width) {
        spawn({ x: x - offsetX, y: y - offsetY, automatic: 'flank' })
        spawn({ x: x + offsetX, y: y + offsetY, automatic: 'flank' })
      }
      remaining += width || troopSpacing
    }
    remaining -= length
    if (erase && point.type === 'up') erase(point)
    last = point.type === 'up' ? null : point
  }

  return {
    sample,
    setEraser(tool: typeof erase) { erase = tool },
    stop() { last = null },
    suppressHold() { suppressed = true },
    hold() {
      if (!last || suppressed) return
      if (erase) return erase(last)
      spawn({ x: last.x, y: last.y, automatic: 'hold' })
    },
  }
}
