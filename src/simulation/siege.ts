import { crossesWater, extent, moatGeometry, overlaps, overlapsWater, span, thickness, type Fort } from '../fort.ts'
import { radius, type Level, type Point } from '../world.ts'

// Align wall ends to the grid. A legal infantry center rounds outside the inflated wall.
const cell = 6
const half = (extent + 2 * span) / cell
const width = 2 * half + 1
const directions = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]

export function createSiege(fort: Fort, center: Point, abilities?: Level['abilities']) {
  const hp = fort.walls.map(() => fort.maxHp)
  const moat = moatGeometry(fort, center)
  const terrain = new Int32Array(width * width)
  const queue = new Int32Array(terrain.length)
  const routes = new Map<Point, { destination: number, next: Int32Array }>()
  const points = Array.from(terrain, (_, i) => ({
    x: center.x + (i % width - half) * cell,
    y: center.y + (Math.floor(i / width) - half) * cell,
  }))

  function blocked(x: number, y: number, size: number): boolean {
    if (moat && overlapsWater(moat, x, y, size)) return true
    const distance = Math.max(Math.abs(x - center.x), Math.abs(y - center.y))
    if (Math.abs(distance - extent) >= thickness / 2 + size) return false
    for (let i = 0; i < hp.length; i++) {
      if (hp[i] && overlaps(fort.walls[i], x, y, size)) return true
    }
    return false
  }

  function sectionAhead(x: number, y: number): number {
    const dx = x - center.x, dy = y - center.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < extent) return -1
    const vertical = Math.abs(dx) > Math.abs(dy)
    const face = vertical ? center.x + Math.sign(dx) * extent : center.y + Math.sign(dy) * extent
    const along = Math.max(-extent, Math.min(extent, vertical ? dy : dx)) + (vertical ? center.y : center.x)
    if (moat && crossesWater(moat, x, y, vertical ? face : along, vertical ? along : face, radius)) return -1
    // Take an opening within one section of the approach, including a gap just made by another rank.
    if (!vertical && face === fort.gate.y && Math.abs(along - fort.gate.x) < span) return -1
    let section = -1
    for (let i = 0; i < hp.length; i++) {
      const wall = fort.walls[i]
      if (wall.vertical !== vertical || (vertical ? wall.x : wall.y) !== face) continue
      const offset = Math.abs(along - (vertical ? wall.y : wall.x))
      if (!hp[i] && offset < span) return -1
      if (offset <= span / 2) section = i
    }
    return section
  }

  function rebuild(): void {
    for (let i = 0; i < terrain.length; i++) {
      const { x, y } = points[i]
      terrain[i] = blocked(x, y, radius) ? -2 : -1
    }
    routes.clear()
  }
  rebuild()

  // One flood per destination cell, shared even when the target is a moving guard.
  function route(goal: Point, destination: number): Int32Array {
    const cached = routes.get(goal)
    if (cached?.destination === destination) return cached.next
    const next = cached?.next ?? new Int32Array(terrain.length)
    next.set(terrain)
    let end = 0
    if (goal === center) {
      for (let i = 0; i < next.length; i++) {
        const { x, y } = points[i]
        if (Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) <= extent - span) {
          next[i] = i
          queue[end++] = i
        }
      }
    } else {
      next[destination] = destination
      queue[end++] = destination
    }
    for (let head = 0; head < end; head++) {
      const i = queue[head]
      for (const step of directions) {
        const j = i + step
        if (next[j] !== -1 || Math.abs(points[j].x - points[i].x) > cell) continue
        const row = Math.round(step / width) * width
        if (next[i + row] === -2 || next[j - row] === -2) continue
        next[j] = i
        queue[end++] = j
      }
    }
    routes.set(goal, { destination, next })
    return next
  }

  function coordinate(delta: number): number {
    return half + Math.max(-half, Math.min(half, Math.round(delta / cell)))
  }

  function approach(x: number, y: number, goal: Point): Point {
    const dx = x - center.x, dy = y - center.y
    if (goal === center) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < extent - thickness / 2 - radius) return center
    } else if (!moat || !crossesWater(moat, x, y, goal.x, goal.y, radius)) return goal
    const next = route(goal, coordinate(goal.x - center.x) + width * coordinate(goal.y - center.y))
    let i = coordinate(dx) + width * coordinate(dy)
    for (let k = 0; k < 3; k++) {
      const point = points[next[i]]
      if (moat && crossesWater(moat, x, y, point.x, point.y, radius)) break
      i = next[i]
    }
    return points[i]
  }

  function collapse(): void {
    hp.fill(0)
    rebuild()
  }

  function visible(from: Point, x: number, y: number): boolean {
    for (let i = 0; i < hp.length; i++) {
      if (!hp[i]) continue
      const w = fort.walls[i]
      const t = w.vertical ? (w.x - from.x) / (x - from.x) : (w.y - from.y) / (y - from.y)
      if (t >= 0 && t <= 1) {
        const offset = w.vertical ? from.y + t * (y - from.y) - w.y : from.x + t * (x - from.x) - w.x
        if (Math.abs(offset) <= span / 2) return false
      }
    }
    return true
  }

  function damage(index: number, amount: number, onSapped: (wall: Point, life: number) => void): void {
    hp[index] = Math.max(0, hp[index] - amount)
    if (hp[index]) return
    if (abilities?.has('sappers')) {
      const wall = fort.walls[index]
      fort.walls.forEach((neighbor, i) => {
        if (hp[i] && wall.vertical === neighbor.vertical && Math.abs(wall.x - neighbor.x) + Math.abs(wall.y - neighbor.y) === span) {
          onSapped(neighbor, hp[i])
          hp[i] = 0
        }
      })
    }
    rebuild()
  }

  return { hp, moat, blocked, sectionAhead, approach, damage, collapse, visible }
}
