import type { Race } from '../content/races.ts'
import type { GuardSnapshot } from '../world.ts'
import { projection, rest } from '../world-core.ts'
import { actionFrame, unitArt, type Power, type UnitArt, type UnitCatalog, type UnitSlot } from '../content/units.ts'
import { wizardFrame } from './wizard-frame.ts'
import { portraitSize } from './portrait-size.ts'
import { directions, idleFrame, standFrame, troopFrames } from './troop.ts'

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
export const poseHeight: Record<Race, Record<FieldArt, number>> = {
  humans: { civilian: 17, worker: 19, infantry: 32, archer: 23, medic: 28, engineer: 44, fast: 44, flier: 50, legendary: 190 },
  demons: { civilian: 17, worker: 19, infantry: 34, archer: 27, medic: 57, engineer: 29, fast: 38, flier: 29, legendary: 184 },
}

const sizes = {
  civilian: { width: 32, height: 32, feet: 24 },
  worker: { width: 40, height: 40, feet: 30 },
  infantry: { width: 48, height: 46, feet: 42 },
  archer: { width: 38, height: 36, feet: 32 },
  medic: { width: 90, height: 80, feet: 71 },
  engineer: { width: 74, height: 72, feet: 56 },
  fast: { width: 62, height: 58, feet: 54 },
  flier: { width: 84, height: 82, feet: 65 },
  legendary: { width: 304, height: 244, feet: 226 },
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
const tallest = (art: FieldArt) => Math.max(poseHeight.humans[art], poseHeight.demons[art])
export const shadowHeight = (art: FieldArt) => art === 'legendary' ? 71 : Math.floor(tallest(art) * .45) + 1
export const shadowTop = (art: FieldArt) => art === 'legendary' ? 37 : Math.round(shadowHeight(art) * .6)

// One close page per colossus bearing keeps a whole attack and its shadows
// resident. Both passing steps share a pose to fit the normal 4096px sheet.
const poses = Array.from({ length: unitFrames }, (_, i) => i)
export const sentryShot = unitFrames
const archerPoses = [...poses, sentryShot, sentryShot + 1]
const colossalPoses = poses.filter(frame => frame !== 2)
export const factionRows = fieldArt.length + unitViews - 1
const strips = new Map(fieldArt.map(art => {
  const count = art === 'legendary' ? unitViews : 1
  const views = unitViews / count
  return [art, Array.from({ length: count }, (_, index) => ({
    index, views, first: index * views, poses: art === 'legendary' ? colossalPoses : art === 'archer' ? archerPoses : poses,
    row: index ? fieldArt.length + index - 1 : fieldArt.indexOf(art),
    name: art + (index ? '-' + index : '') + '-close',
  }))]
}))
export const unitBands = (art: FieldArt) => strips.get(art)!
export type UnitBand = ReturnType<typeof unitBands>[number]
export const sheetHeight = (art: FieldArt) => (sizes[art].height + shadowHeight(art)) * unitBands(art)[0].poses.length

function packFrames(art: FieldArt): UnitFrame {
  const size = sizes[art]
  const { u, v } = pack(size.width * unitViews, sheetHeight(art))
  return { ...size, u, v, left: size.width / 2 }
}

for (const art of fieldArt.toSorted((a, b) => sheetHeight(b) - sheetHeight(a))) animated.set(art, packFrames(art))
export const unitPageHeight = Math.max(...blocks.map(({ v, height }) => v + height))

export function unitAttackFrame(power: Power, tick: number) {
  // Archers release a shot before the reported impact. The cast and swing poses peak on contact.
  const contact = actionFrame(power)
  const age = tick - contact
  if (age < 0) return tick < contact / 2 ? 4 : 5
  return age < 3 ? 6 : age < 7 ? 7 : standFrame
}

export function relaxedFrame(frame: number, pose: number | undefined): number {
  if (frame < standFrame) return frame
  return pose === rest.lie ? lyingFrame : pose === rest.sit ? seatedFrame : frame
}

export function siegeMachine(art: FieldArt, race: Race): boolean {
  return race === 'humans' && (art === 'engineer' || art === 'flier')
}

// Only natural flyers beat their wings. A thrown ground unit can be airborne too.
export function hoverFrame(art: FieldArt, race: Race, tick: number, id: number): number {
  if (art !== (race === 'humans' ? 'legendary' : 'flier')) return 0
  return Math.floor((tick + Math.abs(id) * 7) / (art === 'legendary' ? 8 : 4)) % 4
}

// Fold the wings, knees or forelegs before landing. Engines release their
// load and kick back on the carriage before breaking into wreckage.
const collapse = [5, seatedFrame, lyingFrame]
const stumble = [0, 5, lyingFrame]
const breakApart = [5, 6, 7]
export function deathFrame(art: UnitArt, race: Race, frame: number, reduced: boolean): number {
  if (reduced || frame >= collapse.length) return fallenFrame
  if (art === 'fast' && race === 'demons') return stumble[frame]
  return (siegeMachine(art, race) ? breakApart : collapse)[frame]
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

type Pose = UnitFrame & { band: UnitBand, shadowV: number, shadowOffset: number, shadowRows: number }
const frames = new Map<FieldArt, readonly Pose[]>()
for (const [art, tile] of animated) {
  const count = art === 'archer' ? archerPoses.length : unitFrames
  frames.set(art, Array.from({ length: count * directions }, (_, index) => {
    const d = index % directions, frame = Math.floor(index / directions)
    const { x, y, view } = headings[d]
    const reach = art === 'civilian' ? 0 : tallest(art) * (frame === 6 ? .11 : frame === 7 ? .055 : 0)
    const pose = art === 'legendary' && frame === 2 ? 0 : frame
    const band = unitBands(art)[art === 'legendary' ? view : 0]
    const row = band.poses.indexOf(pose)
    return { ...tile, band, u: tile.u + view * tile.width, v: tile.v + row * tile.height,
      shadowV: tile.v + band.poses.length * tile.height + row * shadowHeight(art),
      shadowOffset: tile.feet - shadowTop(art), shadowRows: shadowHeight(art),
      left: tile.left - x * reach, feet: tile.feet - y * reach }
  }))
}

export function unitTop(height: number): number {
  return Math.ceil(height * 1.16) + 2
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
