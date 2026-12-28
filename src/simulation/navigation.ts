import { bothElevations, cellAt, center, elevations, routes, tile, trailDistances, trailWidth } from '../terrain.ts'
import { radius, type Level, type Point } from '../world.ts'

export function navigation(level: Level) {
  const { width, height, terrain } = level
  const road = terrain && trailDistances(level)
  const fields = new Map<Point, { destination: number, next: Int32Array }>()
  const points = terrain?.cells.map((_, i) => center(level, i))
  const cols = width / tile

  function pace(x: number, y: number): number {
    return road && road(x, y) <= trailWidth ? 1.4 : 1
  }

  // Sweep the footprint through each row touched by the segment, including corners.
  function clear(x: number, y: number, p: Point): boolean {
    const dx = p.x - x, dy = p.y - y
    const left = x + width / 2, top = y + height / 2
    const first = Math.floor((top + Math.min(0, dy) - radius) / tile)
    const last = Math.ceil((top + Math.max(0, dy) + radius) / tile)
    let allowed = bothElevations
    for (let row = first; row < last; row++) {
      const a = row * tile - radius - top, b = a + tile + radius * 2
      const start = dy ? Math.max(0, (dy > 0 ? a : b) / dy) : 0
      const end = dy ? Math.min(1, (dy > 0 ? b : a) / dy) : 1
      const from = Math.floor((left + dx * (dx > 0 ? start : end) - radius) / tile)
      const to = Math.ceil((left + dx * (dx > 0 ? end : start) + radius) / tile)
      for (let col = from; col < to; col++) {
        allowed &= elevations(terrain!.cells[row * cols + col])
        if (!allowed) return false
      }
    }
    return true
  }

  function approach(x: number, y: number, goal: Point): Point {
    if (!terrain || !points || clear(x, y, goal)) return goal
    const destination = cellAt(level, goal.x, goal.y)
    let field = fields.get(goal)
    if (field?.destination !== destination) {
      field = { destination, next: routes(cols, terrain.cells, destination) }
      fields.set(goal, field)
    }
    let i = cellAt(level, x, y)
    for (let step = 0; step < 5 && i !== destination; step++) {
      const next = field.next[i]
      if (!clear(x, y, points[next])) break
      i = next
    }
    return points[i]
  }

  return { approach, pace }
}
