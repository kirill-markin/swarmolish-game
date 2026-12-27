import { troop, type Troop } from './content/creatures.ts'
import { radius, type Level, type Point } from './world.ts'

export const span = 36
export const extent = 2.5 * span
export const thickness = 10
const innerBank = extent + 6
export const outerBank = innerBank + 24

export type Wall = Readonly<Point & { vertical: boolean }>
export type Fort = Readonly<{
  keep: number
  moat?: 'full' | 'left' | 'right'
  gate: Point
  walls: readonly Wall[]
  maxHp: number
}>

type Bounds = Readonly<{ left: number, right: number, top: number, bottom: number }>
export type Moat = Readonly<{ water: readonly Bounds[], bridge: Bounds }>

export function moatGeometry(fort: Fort, center: Point): Moat | undefined {
  if (!fort.moat) return
  const left = center.x - outerBank, right = center.x + outerBank
  const top = center.y - innerBank, bottom = center.y + innerBank
  const bridge = {
    left: fort.gate.x - span / 2, right: fort.gate.x + span / 2,
    top: bottom, bottom: center.y + outerBank,
  }
  const water = [
    { left, right, top: center.y - outerBank, bottom: top },
    { left, right: bridge.left, top: bottom, bottom: bridge.bottom },
    { left: bridge.right, right, top: bottom, bottom: bridge.bottom },
  ]
  if (fort.moat !== 'left') water.push({ left, right: center.x - innerBank, top, bottom })
  if (fort.moat !== 'right') water.push({ left: center.x + innerBank, right, top, bottom })
  return { water, bridge }
}

export function overlapsWater(moat: Moat, x: number, y: number, size: number): boolean {
  return crossesWater(moat, x, y, x, y, size)
}

export function crossesWater(moat: Moat, x: number, y: number, toX: number, toY: number, size: number): boolean {
  const dx = toX - x, dy = toY - y
  for (const bank of moat.water) {
    const left = bank.left - size, right = bank.right + size
    const top = bank.top - size, bottom = bank.bottom + size
    if ((x <= left && toX <= left) || (x >= right && toX >= right)
      || (y <= top && toY <= top) || (y >= bottom && toY >= bottom)) continue
    if (!dx || !dy) return true
    // A diagonal cuts the inflated rectangle only while both axis intervals overlap.
    const startX = ((dx > 0 ? left : right) - x) / dx
    const endX = ((dx > 0 ? right : left) - x) / dx
    const startY = ((dy > 0 ? top : bottom) - y) / dy
    const endY = ((dy > 0 ? bottom : top) - y) / dy
    if (startX < endY && startY < endX) return true
  }
  return false
}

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

export function breachSection(fort: Fort, hp: readonly number[], x: number, y: number, kind: Troop): number {
  const section = assaultSection(fort, hp, x, y)
  if (section < 0 || !fort.moat || kind === troop.archer) return section
  const wall = fort.walls[section]
  const flank = wall.x < fort.gate.x ? 'left' : 'right'
  return wall.vertical && fort.moat === flank ? section : -1
}

export function assaultSection(fort: Fort, hp: readonly number[], x: number, y: number): number {
  for (let i = 0; i < fort.walls.length; i++) {
    if (!hp[i]) continue
    const wall = fort.walls[i]
    const dx = Math.abs(x - wall.x), dy = Math.abs(y - wall.y)
    const gap = wall.vertical ? dx : dy
    if ((wall.vertical ? dy : dx) <= span / 2 && gap < 40) return i
  }
  return -1
}
