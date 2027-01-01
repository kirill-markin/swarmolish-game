import { maxBrushRows, troopSpacing } from '../world-core.ts'
import type { Brush, Level, Point } from '../world.ts'

export type StrokeSample = Brush & { suppressHold?: true }
export type SpawnPoint = Point & { automatic?: 'hold' | 'flank' }

export function brushSpread(abilities: Level['abilities'], radius: number) {
  const rows = maxBrushRows(abilities)
  if (rows > 1) return { rows, spacing: Math.max(troopSpacing, 2 * radius + .25) }
}

export function createStroke(spawn: (point: SpawnPoint) => void, spread?: () => ReturnType<typeof brushSpread>) {
  let erase: ((point: Point) => void) | undefined
  let last: Point | null = null
  let remaining = troopSpacing
  let suppressed = false

  function sample(point: StrokeSample): void {
    suppressed = !!point.suppressHold
    const apply = erase ?? spawn
    const brush = erase || point.rows === 1 ? undefined : spread?.()
    const spacing = brush?.spacing ?? troopSpacing
    if (point.type === 'down') {
      last = point
      remaining = spacing
      apply(point)
      return
    }
    if (!last) return
    const dx = point.x - last.x
    const dy = point.y - last.y
    const length = Math.hypot(dx, dy)
    const flanks = brush ? (Math.min(point.rows ?? brush.rows, brush.rows) - 1) / 2 : 0
    const offsetX = flanks && length && -dy * spacing / length, offsetY = flanks && length && dx * spacing / length
    while (remaining <= length) {
      const x = last.x + dx * remaining / length, y = last.y + dy * remaining / length
      apply({ x, y })
      for (let row = 1; row <= flanks; row++) {
        spawn({ x: x - row * offsetX, y: y - row * offsetY, automatic: 'flank' })
        spawn({ x: x + row * offsetX, y: y + row * offsetY, automatic: 'flank' })
      }
      remaining += spacing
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
