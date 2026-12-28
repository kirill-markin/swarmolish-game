import type { Garrison } from './content/buildings.ts'
import { radius } from './world-core.ts'
import type { Level, Point } from './world.ts'

const wallSpan = 36
const fortExtent = 2.5 * wallSpan
// Keep each published profile immutable. New generation selects a new profile.
export const fortProfiles = Object.freeze({
  1: Object.freeze({ span: wallSpan, extent: fortExtent, thickness: 10, innerBank: fortExtent + 6, outerBank: fortExtent + 30 }),
})
export type FortProfile = keyof typeof fortProfiles
export const originalFortProfile = 1
export const currentFortProfile: FortProfile = 1
export const { span, extent, thickness, outerBank } = fortProfiles[currentFortProfile]

export function fortGeometry(fort: Fort | undefined) {
  return fortProfiles[fort?.profile ?? originalFortProfile]
}

export type Wall = Readonly<Point & { vertical: boolean }>
export type Fort = Readonly<{
  keep: number
  profile?: FortProfile
  moat?: 'full' | 'left' | 'right'
  gate: Point
  walls: readonly Wall[]
  maxHp: number
  garrison?: Garrison // Shared by every standing section.
}>

type Bounds = Readonly<{ left: number, right: number, top: number, bottom: number }>
export type Moat = Readonly<{ water: readonly Bounds[], bridge: Bounds }>

export function moatGeometry(fort: Fort, center: Point): Moat | undefined {
  if (!fort.moat) return
  const { span, innerBank, outerBank } = fortGeometry(fort)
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
  return { keep, gate, walls, maxHp, profile: currentFortProfile }
}

export function overlaps(wall: Wall, x: number, y: number, size: number, geometry?: ReturnType<typeof fortGeometry>): boolean {
  const { span, thickness } = geometry ?? fortGeometry(undefined)
  return Math.abs(x - wall.x) < (wall.vertical ? thickness : span) / 2 + size
    && Math.abs(y - wall.y) < (wall.vertical ? span : thickness) / 2 + size
}

export function crossesWall(wall: Wall, start: Point, end: Point, size: number, geometry?: ReturnType<typeof fortGeometry>): boolean {
  const { span, thickness } = geometry ?? fortGeometry(undefined)
  const acrossLimit = thickness / 2 + size, alongLimit = span / 2 + size
  const across = wall.vertical ? start.x - wall.x : start.y - wall.y
  const toAcross = wall.vertical ? end.x - wall.x : end.y - wall.y
  if (Math.min(across, toAcross) >= acrossLimit || Math.max(across, toAcross) <= -acrossLimit) return false
  const delta = toAcross - across
  const enter = delta ? Math.max(0, ((delta > 0 ? -acrossLimit : acrossLimit) - across) / delta) : 0
  const exit = delta ? Math.min(1, ((delta > 0 ? acrossLimit : -acrossLimit) - across) / delta) : 1
  const along = wall.vertical ? start.y - wall.y : start.x - wall.x
  const shift = wall.vertical ? end.y - start.y : end.x - start.x
  const first = along + enter * shift, last = along + exit * shift
  return Math.min(first, last) < alongLimit && Math.max(first, last) > -alongLimit
}

export function protectedGround(level: Level, x: number, y: number, footprint?: number): boolean {
  if (!level.fort) return false
  const center = level.buildings[level.fort.keep]
  const { extent, thickness } = fortGeometry(level.fort)
  return Math.max(Math.abs(x - center.x), Math.abs(y - center.y)) < extent + thickness / 2 + (footprint ?? radius)
}

export function initialFortOverlap(fort: Fort, moat: Moat | undefined, { x, y }: Point, size: number): boolean {
  const geometry = fortGeometry(fort)
  return !!(moat && overlapsWater(moat, x, y, size))
    || fort.walls.some(wall => overlaps(wall, x, y, size, geometry))
}
