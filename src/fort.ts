import type { MoatBelt } from './city-moat.ts'
import type { Garrison } from './content/buildings.ts'
import type { MaterialId } from './content/materials.ts'
import { radius } from './world-core.ts'
import type { Level, Point } from './world.ts'

const wallSpan: number = 36
const fortExtent = 2.5 * wallSpan
export const diagonalStep = 24
const scaleX = wallSpan / (2 * diagonalStep)
const moatBanks = { innerBank: 96, outerBank: 120 }

function diagonalProfile(stepY: number) {
  const scaleY = wallSpan / (2 * stepY)
  return Object.freeze({
    diagonal: true as const, span: wallSpan, extent: fortExtent, thickness: 10, ...moatBanks,
    stepY, scaleX, scaleY, radiusScale: Math.hypot(scaleX, scaleY),
  })
}
// Keep each published profile immutable. New generation selects a new profile.
export const fortProfiles = Object.freeze({
  1: Object.freeze({ diagonal: false, span: wallSpan, extent: fortExtent, thickness: 10, innerBank: fortExtent + 6, outerBank: fortExtent + 30 }),
  2: diagonalProfile(18),
  3: diagonalProfile(diagonalStep),
})
export type FortProfile = keyof typeof fortProfiles
export const originalFortProfile = 1
export const currentFortProfile = 3
export const { span, extent, thickness, outerBank } = fortProfiles[currentFortProfile]

export function fortGeometry(fort: Fort | undefined) {
  return fortProfiles[fort?.profile ?? originalFortProfile]
}

export type Wall = Readonly<Point & { vertical: boolean }>
export type Fort = Readonly<{
  keep: number
  profile?: FortProfile
  moat?: 'tiered' | 'double' | 'full' | 'left' | 'right'
  gate: Point
  walls: readonly Wall[]
  maxHp: number
  garrison?: Garrison // Shared by every standing section.
}>

export type InnerWard = Readonly<{
  split: boolean
  gates: readonly number[]
  material: MaterialId
  maxHp: number
}>

type Rampart = Readonly<{
  center: Point
  columns: number
  rows: number
  material: MaterialId
  maxHp: number
  gateMaxHp: number
  gates: readonly number[] // Main entrance first.
  posts: readonly number[]
}>

export type Outwork = Rampart & Readonly<{ profile: 3, cuts: readonly number[] }>

export type CityWall = Rampart & Readonly<{
  outwork?: Outwork
  additionalOutworks?: readonly Outwork[]
  profile?: 3
  cuts?: readonly number[] // Clockwise corner trims from north. Negative east/west values add an inward dogleg.
  bastion?: true
  expansion?: number
  growthSide?: number
  winding?: true
  ward?: InnerWard
  cliff?: true
  garrison?: Garrison
}>

export function outworks(city: Pick<CityWall, 'outwork' | 'additionalOutworks'> | undefined): readonly Outwork[] {
  return city?.outwork ? [city.outwork, ...(city.additionalOutworks ?? [])] : []
}

type Bounds = Readonly<{ left: number, right: number, top: number, bottom: number }>
type Geometry = ReturnType<typeof fortGeometry>

// Collision runs in the fort's two ground axes. Store actual world positions in
// snapshots so projectiles, targeting, rendering and old checkpoints agree.
export function fortPoint(center: Point, x: number, y: number, geometry: Geometry): Point {
  if (!geometry.diagonal) return { x, y }
  const u = (x - center.x) * geometry.scaleX, v = (y - center.y) * geometry.scaleY
  return { x: center.x + v + u, y: center.y + v - u }
}

export function worldPoint(center: Point, x: number, y: number, geometry: Geometry): Point {
  if (!geometry.diagonal) return { x, y }
  const u = x - center.x, v = y - center.y
  return { x: center.x + (u - v) / (2 * geometry.scaleX), y: center.y + (u + v) / (2 * geometry.scaleY) }
}

export function fortRadius(geometry: Geometry, size: number) {
  return geometry.diagonal ? size * geometry.radiusScale : size
}

export type Moat = Readonly<{
  inner?: Moat
  belt?: MoatBelt
  center: Point, geometry: Geometry, water: readonly Bounds[], deck: Bounds, bridge: Bounds
}>

export function moatGeometry(fort: Fort, center: Point): Moat | undefined {
  if (!fort.moat) return
  const geometry = fortGeometry(fort)
  const inner = channel(fort, center, geometry)
  if (fort.moat !== 'double') return inner
  const gap = 48
  return { ...channel(fort, center, { ...geometry, innerBank: geometry.innerBank + gap, outerBank: geometry.outerBank + gap }), inner }
}

function channel(fort: Fort, center: Point, geometry: Geometry): Moat {
  const { span, innerBank, outerBank, diagonal } = geometry
  const gate = fortPoint(center, fort.gate.x, fort.gate.y, geometry)
  const flip = diagonal && gate.x - center.x > gate.y - center.y
  const along = flip ? gate.y - center.y : gate.x - center.x
  // The deck flares towards the road, leaving the straight approach clear too.
  const start = along - span / 2, end = along + span / 2 + (diagonal ? outerBank - innerBank : 0)
  function bank(x1: number, x2: number, y1: number, y2: number): Bounds {
    return {
      left: center.x + (flip ? y1 : x1), right: center.x + (flip ? y2 : x2),
      top: center.y + (flip ? x1 : y1), bottom: center.y + (flip ? x2 : y2),
    }
  }
  const water = [
    bank(-outerBank, outerBank, -outerBank, -innerBank),
    bank(-outerBank, start, innerBank, outerBank),
    bank(end, outerBank, innerBank, outerBank),
  ]
  if (fort.moat !== (flip ? 'right' : 'left')) water.push(bank(-outerBank, -innerBank, -innerBank, innerBank))
  if (fort.moat !== (flip ? 'left' : 'right')) water.push(bank(innerBank, outerBank, -innerBank, innerBank))
  const deck = bank(start, end, innerBank, outerBank)
  const { left, right, top, bottom } = deck
  const project = (x: number, y: number) => worldPoint(center, x, y, geometry)
  const bridge = {
    left: project(left, bottom).x, right: project(right, top).x,
    top: project(left, top).y, bottom: project(right, bottom).y,
  }
  return { center, geometry, water, deck, bridge }
}

export function overlapsWater(moat: Moat, x: number, y: number, size: number): boolean {
  return crossesWater(moat, x, y, x, y, size)
}

// Clip the swept body against each convex piece of the moat. The outer
// bounds reject most queries without testing any of the sloping banks.
function crossesBelt(belt: MoatBelt, x: number, y: number, toX: number, toY: number, size: number) {
  const left = Math.min(x, toX) - size, right = Math.max(x, toX) + size
  const top = Math.min(y, toY) - size, bottom = Math.max(y, toY) + size
  for (const bank of belt.water) {
    if (right <= bank.left || left >= bank.right || bottom <= bank.top || top >= bank.bottom) continue
    let enter = 0, exit = 1
    for (const edge of bank.edges) {
      const room = edge.limit + size - x * edge.x - y * edge.y
      const delta = (toX - x) * edge.x + (toY - y) * edge.y
      if (delta > 0) exit = Math.min(exit, room / delta)
      else if (delta < 0) enter = Math.max(enter, room / delta)
      else if (room < 0) exit = 0
      if (enter >= exit) break
    }
    if (enter < exit) return true
  }
  return false
}

export function crossesWater(moat: Moat, x: number, y: number, toX: number, toY: number, size: number): boolean {
  if (moat.belt && crossesBelt(moat.belt, x, y, toX, toY, size)) return true
  if (moat.inner && crossesWater(moat.inner, x, y, toX, toY, size)) return true
  if (moat.geometry.diagonal) {
    const a = fortPoint(moat.center, x, y, moat.geometry)
    const b = fortPoint(moat.center, toX, toY, moat.geometry)
    x = a.x
    y = a.y
    toX = b.x
    toY = b.y
    size = fortRadius(moat.geometry, size)
  }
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

export function enclose(center: Point, keep: number, gateOffset: number, maxHp: number, profile: FortProfile = currentFortProfile): Fort {
  const geometry = fortProfiles[profile]
  const { span, extent, diagonal } = geometry
  const gateVertical = diagonal && gateOffset > 0
  const offset = diagonal ? Math.abs(gateOffset) : gateOffset
  function place(vertical: boolean, across: number, along: number) {
    return worldPoint(center, center.x + (vertical ? across : along), center.y + (vertical ? along : across), geometry)
  }
  const walls: Wall[] = []
  for (const sign of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      for (const vertical of [false, true]) {
        if (sign === 1 && i * span === offset && vertical === gateVertical) continue
        walls.push({ ...place(vertical, sign * extent, i * span), vertical })
      }
    }
  }
  return { keep, gate: place(gateVertical, extent, offset), walls, maxHp, profile }
}

export function wallTargetPoint(wall: Wall, x: number, y: number, geometry: Geometry) {
  const dx = geometry.diagonal ? (wall.vertical ? -diagonalStep : diagonalStep) / geometry.span : Number(!wall.vertical)
  const dy = geometry.diagonal ? geometry.stepY / geometry.span : Number(wall.vertical)
  const along = ((x - wall.x) * dx + (y - wall.y) * dy) / (dx * dx + dy * dy)
  const t = Math.max(-geometry.span / 2, Math.min(geometry.span / 2, along))
  return { x: wall.x + t * dx, y: wall.y + t * dy }
}

export function overlaps(wall: Wall, x: number, y: number, size: number, geometry = fortGeometry(undefined)): boolean {
  const { span, thickness } = geometry
  const p = fortPoint(wall, x, y, geometry)
  size = fortRadius(geometry, size)
  return Math.abs(p.x - wall.x) < (wall.vertical ? thickness : span) / 2 + size
    && Math.abs(p.y - wall.y) < (wall.vertical ? span : thickness) / 2 + size
}

export function crossesWall(wall: Wall, start: Point, end: Point, size: number, geometry = fortGeometry(undefined)): boolean {
  const { span, thickness } = geometry
  if (geometry.diagonal) {
    start = fortPoint(wall, start.x, start.y, geometry)
    end = fortPoint(wall, end.x, end.y, geometry)
    size = fortRadius(geometry, size)
  }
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
  const geometry = fortGeometry(level.fort)
  const p = fortPoint(center, x, y, geometry)
  return Math.max(Math.abs(p.x - center.x), Math.abs(p.y - center.y)) < geometry.extent + geometry.thickness / 2 + fortRadius(geometry, footprint ?? radius)
}

export function initialFortOverlap(fort: Fort, moat: Moat | undefined, { x, y }: Point, size: number): boolean {
  const geometry = fortGeometry(fort)
  return !!(moat && overlapsWater(moat, x, y, size))
    || fort.walls.some(wall => overlaps(wall, x, y, size, geometry))
}
