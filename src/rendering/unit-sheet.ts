import type { GuardSnapshot } from '../world.ts'
import { projection, rest } from '../world-core.ts'
import { actionFrame, unitArt, type Power, type UnitArt, type UnitCatalog, type UnitSlot } from '../content/units.ts'
import { wizardFrame } from './wizard-frame.ts'
import { portraitSize } from './portrait-size.ts'
import { directions, idleFrame, troopFrames } from './troop.ts'

export const unitPageWidth = 4096
export const unitViews = 8
export const closeScale = 4
export const fallenFrame = troopFrames
export const seatedFrame = 11
export const lyingFrame = fallenFrame + 1
export const unitFrames = lyingFrame + 1
export const fieldArt = [...unitArt, 'civilian'] as const
export type FieldArt = typeof fieldArt[number]
export type UnitFrame = Readonly<{ u: number, v: number, width: number, height: number, left: number, feet: number }>
type UnitSize = Pick<UnitFrame, 'width' | 'height' | 'feet'>
type Rect = Pick<UnitFrame, 'u' | 'v' | 'width' | 'height'>
export const poseHeight: Record<FieldArt, number> = {
  civilian: 17, worker: 19, infantry: 23, archer: 23, infantryVeteran: 29, infantryElite: 34,
  archerVeteran: 29, archerElite: 31, medic: 28, engineer: 29, fast: 38, flier: 29,
  guard0: 46, veteranGuard: 58, eliteGuard: 63, legendary: 73,
}

const sizes = {
  civilian: { width: 32, height: 32, feet: 24 },
  worker: { width: 40, height: 40, feet: 30 },
  infantry: { width: 40, height: 42, feet: 32 },
  archer: { width: 38, height: 42, feet: 32 },
  infantryVeteran: { width: 56, height: 51, feet: 43 },
  archerVeteran: { width: 52, height: 49, feet: 41 },
  infantryElite: { width: 60, height: 56, feet: 49 },
  archerElite: { width: 50, height: 53, feet: 44 },
  medic: { width: 50, height: 47, feet: 39 },
  engineer: { width: 52, height: 48, feet: 40 },
  fast: { width: 66, height: 59, feet: 48 },
  flier: { width: 66, height: 67, feet: 55 },
  guard0: { width: 84, height: 74, feet: 59 },
  veteranGuard: { width: 104, height: 96, feet: 79 },
  eliteGuard: { width: 112, height: 99, feet: 80 },
  legendary: { width: 132, height: 112, feet: 94 },
} as const satisfies Record<FieldArt, UnitSize>
const blocks: Rect[] = []

function pack(width: number, height: number): Rect {
  const columns = [0, ...blocks.map(rect => rect.u + rect.width)].sort((a, b) => a - b)
  const rows = [0, ...blocks.map(rect => rect.v + rect.height)].sort((a, b) => a - b)
  for (const v of rows) {
    for (const u of columns) {
      if (u + width > unitPageWidth || v + height > unitPageWidth || blocks.some(b => u < b.u + b.width && u + width > b.u && v < b.v + b.height && v + height > b.v)) continue
      const rect = { u, v, width, height }
      blocks.push(rect)
      return rect
    }
  }
  throw new RangeError(`Cannot pack the ${width}×${height} unit sprite block`)
}

const animated = new Map<FieldArt, UnitFrame>()
export const shadowHeight = (art: FieldArt) => Math.floor(poseHeight[art] * .45) + 1
export const shadowTop = (art: FieldArt) => Math.round(shadowHeight(art) * .6)
export const sheetHeight = (art: FieldArt) => (sizes[art].height + shadowHeight(art)) * unitFrames

function packFrames(art: FieldArt): UnitFrame {
  const size = sizes[art]
  const { u, v } = pack(size.width * unitViews, sheetHeight(art))
  return { ...size, u, v, left: size.width / 2 }
}

for (const art of fieldArt) animated.set(art, packFrames(art))
export const unitPageHeight = Math.max(...blocks.map(({ v, height }) => v + height))

export function unitAttackFrame(power: Power, tick: number) {
  // Archers release a shot before the reported impact. The cast and swing poses peak on contact.
  const contact = actionFrame(power)
  const age = tick - contact
  if (age < 0) return tick < contact / 2 ? 4 : 5
  return age < 3 ? 6 : age < 7 ? 7 : 0
}

export function relaxedFrame(frame: number, pose: number | undefined): number {
  if (frame < 8) return frame
  return pose === rest.lie ? lyingFrame : pose === rest.sit ? seatedFrame : frame
}

export function unitAnimationFrame(
  { x, y, attackTick, runPhase, idleTicks }: Pick<GuardSnapshot, 'x' | 'y' | 'attackTick' | 'runPhase' | 'idleTicks'>,
  power: Power,
): number {
  if (attackTick >= 0) return unitAttackFrame(power, attackTick)
  return runPhase < 0 ? idleFrame(x, y, idleTicks) : Math.floor(runPhase / 3)
}

function heading(index: number, count: number) {
  const angle = index * 2 * Math.PI / count
  const x = Math.cos(angle), y = Math.sin(angle) * projection
  return { x, y, bearing: Math.atan2(y, x) }
}

// Compare the projected headings on screen. Rounding world sectors breaks
// mirror symmetry at the half steps between the eight drawings.
const views = Array.from({ length: unitViews }, (_, i) => heading(i, unitViews).bearing)
const headings = Array.from({ length: directions }, (_, i) => {
  const { x, y, bearing } = heading(i, directions)
  const view = views.reduce((best, angle, index) =>
    Math.cos(angle - bearing) > Math.cos(views[best] - bearing) ? index : best, 0)
  return { x, y, view }
})

type Pose = UnitFrame & { shadowV: number, shadowOffset: number, shadowRows: number }
const frames = new Map<FieldArt, readonly Pose[]>()
for (const [art, tile] of animated) {
  frames.set(art, Array.from({ length: unitFrames * directions }, (_, index) => {
    const d = index % directions, frame = Math.floor(index / directions)
    const { x, y, view } = headings[d]
    const reach = art === 'civilian' ? 0 : poseHeight[art] * (frame === 6 ? .11 : frame === 7 ? .055 : 0)
    return { ...tile, u: tile.u + view * tile.width, v: tile.v + frame * tile.height,
      shadowV: tile.v + unitFrames * tile.height + frame * shadowHeight(art),
      shadowOffset: tile.feet - shadowTop(art), shadowRows: shadowHeight(art),
      left: tile.left - x * reach, feet: tile.feet - y * reach }
  }))
}

export function unitTop(art: UnitArt): number {
  return Math.ceil(poseHeight[art] * 1.16) + 2
}

export function unitFrame(art: FieldArt, direction: number, frame: number): Pose {
  return frames.get(art)![frame * directions + direction]
}

export function starterFrames(catalog: UnitCatalog) {
  const { art } = catalog.bySlot.get(catalog.opening.starter)!
  const body = animated.get(art)!
  return { body, height: sheetHeight(art), wizardU: portraitSize, shadowU: portraitSize + wizardFrame.width }
}

export function portraitOffset(catalog: UnitCatalog, slot: UnitSlot): number {
  const index = catalog.order.findIndex(spec => spec.slot === slot)
  if (index < 0) throw new RangeError(`No portrait for ${catalog.race} unit slot ${slot}`)
  return index * portraitSize
}
