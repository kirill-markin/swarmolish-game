import { extent, overlaps, span, thickness, type Fort } from '../fort.ts'
import { radius, type Level, type Point } from '../world.ts'

// Align wall ends to the grid. A legal infantry center rounds outside the inflated wall.
const cell = 6
const half = (extent + 2 * span) / cell
const width = 2 * half + 1
const directions = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1]

export function createSiege(fort: Fort, center: Point, abilities?: Level['abilities']) {
  const hp = fort.walls.map(() => fort.maxHp)
  const next = new Int32Array(width * width)
  const queue = new Int32Array(next.length)
  const points = Array.from(next, (_, i) => ({
    x: center.x + (i % width - half) * cell,
    y: center.y + (Math.floor(i / width) - half) * cell,
  }))

  function blocked(x: number, y: number, size: number): boolean {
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

  // Flood outward once per breach. Each reachable cell points back toward the courtyard.
  function rebuild(): void {
    let end = 0
    for (let i = 0; i < next.length; i++) {
      const { x, y } = points[i]
      next[i] = blocked(x, y, radius) ? -2 : -1
      if (Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) <= extent - span) {
        next[i] = i
        queue[end++] = i
      }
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
  }
  rebuild()

  function coordinate(delta: number): number {
    return half + Math.max(-half, Math.min(half, Math.round(delta / cell)))
  }

  function approach(x: number, y: number): Point {
    const dx = x - center.x, dy = y - center.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < extent - thickness / 2 - radius) return center
    let i = coordinate(dx) + width * coordinate(dy)
    // Look ahead through bends instead of steering at every cell center.
    for (let k = 0; k < 3; k++) i = next[i]
    return points[i]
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

  function damage(index: number, amount: number): void {
    hp[index] = Math.max(0, hp[index] - amount)
    if (hp[index]) return
    if (abilities?.has('sappers')) {
      const wall = fort.walls[index]
      fort.walls.forEach((neighbor, i) => {
        if (wall.vertical === neighbor.vertical && Math.abs(wall.x - neighbor.x) + Math.abs(wall.y - neighbor.y) === span) hp[i] = 0
      })
    }
    rebuild()
  }

  return { hp, blocked, sectionAhead, approach, damage, visible }
}
