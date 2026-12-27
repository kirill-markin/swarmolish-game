import { radius, type Level, type Point } from './world.ts'

export const span = 36
export const extent = 2.5 * span
export const thickness = 10

export type Wall = Readonly<Point & { vertical: boolean }>
export type Fort = Readonly<{
  keep: number
  gate: Point
  walls: readonly Wall[]
  maxHp: number
}>

export function enclose(center: Point, keep: number, gateOffset: number, maxHp: number): Fort {
  const gate = { x: center.x + gateOffset, y: center.y + extent }
  const walls: Wall[] = []
  for (const sign of [-1, 1]) {
    const x = center.x + sign * extent
    const y = center.y + sign * extent
    for (let i = -2; i <= 2; i++) {
      const along = i * span
      if (y !== gate.y || center.x + along !== gate.x) {
        walls.push({ x: center.x + along, y, vertical: false })
      }
      walls.push({ x, y: center.y + along, vertical: true })
    }
  }
  return { keep, gate, walls, maxHp }
}

export function overlaps(wall: Wall, x: number, y: number, size: number): boolean {
  return Math.abs(x - wall.x) < (wall.vertical ? thickness : span) / 2 + size
    && Math.abs(y - wall.y) < (wall.vertical ? span : thickness) / 2 + size
}

export function protectedGround(level: Level, x: number, y: number): boolean {
  if (!level.fort) return false
  const center = level.buildings[level.fort.keep]
  return Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) < extent + thickness / 2 + radius
}

// A stroke along the outside face commits its recruits to that section.
export function assaultSection(fort: Fort, hp: readonly number[], x: number, y: number): number {
  for (let i = 0; i < fort.walls.length; i++) {
    if (!hp[i]) continue
    const wall = fort.walls[i]
    const dx = Math.abs(x - wall.x), dy = Math.abs(y - wall.y)
    const gap = wall.vertical ? dx : dy
    if ((wall.vertical ? dy : dx) <= span / 2 && gap < span) return i
  }
  return -1
}
