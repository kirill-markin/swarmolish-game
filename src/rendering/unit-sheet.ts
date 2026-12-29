import type { GuardSnapshot } from '../world.ts'
import type { Race } from '../content/races.ts'
import { actionFrame, unitArt, type Power, type UnitArt, type UnitCatalog, type UnitSlot } from '../content/units.ts'
import { deathFrames } from './effects.ts'
import { armor, guardFrame, armorRow, fallenGuard, headFrame, heads, paintGuards } from './guard.ts'
import { pixels } from './pixels.ts'
import { portraitSize } from './portrait-size.ts'
import { directions, idleFrame, troopFrames } from './troop.ts'
import { foot, isFoot } from './unit-foot.ts'
import { specialist } from './unit-specialists.ts'
import { elite } from './unit-elites.ts'

export const unitPageWidth = 4096
const guardSpace = { u: armor.u, v: 0, width: directions * armor.width, height: heads.v + 3 * heads.size }
export type UnitFrame = Readonly<{ u: number, v: number, width: number, height: number, left: number, feet: number }>
type UnitSize = Pick<UnitFrame, 'width' | 'height' | 'feet'>
type Rect = Pick<UnitFrame, 'u' | 'v' | 'width' | 'height'>
type GuardArt = 'guard0' | 'guard1' | 'guard2'
type AnimatedArt = Exclude<UnitArt, GuardArt>

const sizes = {
  worker: { width: 40, height: 40, feet: 30 },
  infantry: { width: 40, height: 42, feet: 32 },
  archer: { width: 38, height: 42, feet: 32 },
  infantryVeteran: { width: 56, height: 51, feet: 43 },
  archerVeteran: { width: 42, height: 49, feet: 41 },
  infantryElite: { width: 60, height: 56, feet: 49 },
  archerElite: { width: 50, height: 53, feet: 44 },
  medic: { width: 44, height: 47, feet: 39 },
  engineer: { width: 52, height: 48, feet: 40 },
  fast: { width: 66, height: 59, feet: 48 },
  flier: { width: 66, height: 67, feet: 55 },
  veteranGuard: { width: 104, height: 96, feet: 79 },
  eliteGuard: { width: 102, height: 99, feet: 80 },
  legendary: { width: 96, height: 100, feet: 82 },
} as const satisfies Record<AnimatedArt, UnitSize>
const armoredDeath = { width: 88, height: 76, feet: 57 }
const blocks: Rect[] = [guardSpace]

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

const animated = new Map<AnimatedArt, UnitFrame>()
const falling = new Map<UnitArt, UnitFrame>()
function packFrames(size: UnitSize, columns: number, rows: number): UnitFrame {
  const { u, v } = pack(size.width * columns, size.height * rows)
  return { ...size, u, v, left: size.width / 2 }
}

export function isArmoredArt(art: UnitArt): art is GuardArt {
  return art === 'guard0' || art === 'guard1' || art === 'guard2'
}

export function largeUnitArt(art: UnitArt): boolean {
  return isArmoredArt(art) || art === 'legendary' || art === 'veteranGuard' || art === 'eliteGuard'
}

const tiers = { guard0: 0, guard1: 1, guard2: 2 } as const

const spriteOrder: readonly AnimatedArt[] = ['legendary', 'infantry', 'infantryElite', 'fast', 'veteranGuard', 'archerVeteran', 'archerElite',
  'eliteGuard', 'worker', 'flier', 'infantryVeteran', 'medic', 'archer', 'engineer']
for (const art of spriteOrder) animated.set(art, packFrames(sizes[art], directions, troopFrames))
for (const art of unitArt) falling.set(art, packFrames(isArmoredArt(art) ? armoredDeath : sizes[art], deathFrames, 1))
export const unitPageHeight = Math.max(...blocks.map(({ v, height }) => v + height))

export function unitAttackFrame(power: Power, tick: number) {
  // Archers release a shot before the reported impact. The cast and swing poses peak on contact.
  const contact = actionFrame(power)
  const age = tick - contact
  if (age < 0) return tick < contact / 2 ? 4 : 5
  return age < 3 ? 6 : age < 7 ? 7 : 0
}

export function unitAnimationFrame(
  art: UnitArt, { x, y, attackTick, runPhase, idleTicks }: Pick<GuardSnapshot, 'x' | 'y' | 'attackTick' | 'runPhase' | 'idleTicks'>,
  power: Power, tick: number,
): number {
  if (isArmoredArt(art)) return guardFrame({ x, y, attackTick, runPhase, idleTicks }, power, tick)
  if (attackTick >= 0) return unitAttackFrame(power, attackTick)
  return runPhase < 0 ? idleFrame(x, y, idleTicks) : Math.floor(runPhase / 3)
}

const frames = new Map<UnitArt, readonly (readonly [UnitFrame, UnitFrame?])[]>()
for (const art of unitArt) {
  const count = isArmoredArt(art) ? armor.frames : troopFrames
  frames.set(art, Array.from({ length: count * directions }, (_, index): readonly [UnitFrame, UnitFrame?] => {
    const direction = index % directions, frame = Math.floor(index / directions)
    if (!isArmoredArt(art)) {
      const tile = animated.get(art)!
      return [{ ...tile, u: tile.u + direction * tile.width, v: tile.v + frame * tile.height }]
    }
    const head = headFrame(direction * Math.PI * 2 / directions, frame, tiers[art], directions)
    const row = armorRow(frame)
    return [
      { u: armor.u + direction * armor.width, ...row, width: armor.width, left: armor.width / 2, feet: armor.feet },
      { u: head.u, v: head.v, width: head.size, height: head.size, left: -head.x, feet: -head.y },
    ]
  }))
}

const unitTops = new Map([...frames].map(([art, poses]) =>
  [art, Math.max(...poses.map(([body, head]) => Math.max(body.feet, head?.feet ?? 0)))]))

export function unitTop(art: UnitArt): number {
  return unitTops.get(art)!
}

export function unitParts(art: UnitArt, direction: number, frame: number): readonly [UnitFrame, UnitFrame?] {
  return frames.get(art)![frame * directions + direction]
}

export function unitDeath(art: UnitArt, frame: number): UnitFrame {
  const tile = falling.get(art)!
  return { ...tile, u: tile.u + tile.width * frame }
}

export function starterFrames(catalog: UnitCatalog) {
  const { art } = catalog.bySlot.get(catalog.opening.starter)!
  if (isArmoredArt(art)) throw new RangeError(`The ${catalog.race} starter artwork must fit in a single frame`)
  const body = animated.get(art)!
  const fall = falling.get(art)!
  return { body, fall, height: body.height * troopFrames, portraitX: deathFrames * fall.width }
}

export function portraitOffset(catalog: UnitCatalog, slot: UnitSlot): number {
  const index = catalog.order.findIndex(spec => spec.slot === slot)
  if (index < 0) throw new RangeError(`No portrait for ${catalog.race} unit slot ${slot}`)
  return index * portraitSize
}

type UnitSources = Record<'portraits' | 'foot' | 'specialists' | 'elites', OffscreenCanvas>

export function unitAtlas({ race, order }: UnitCatalog, sources: UnitSources) {
  const brush = pixels(unitPageWidth, unitPageHeight)
  const { canvas, ctx } = brush
  const recipes = new Set(order.map(({ art }) => art))
  if ([...recipes].some(isArmoredArt)) {
    const heads = order.findIndex(unit => unit.art === 'guard0')
    paintGuards(brush, directions, race, sources.portraits, heads * portraitSize)
  }
  for (const art of recipes) {
    if (isArmoredArt(art)) continue
    for (let d = 0; d < directions; d++) {
      const angle = d * Math.PI * 2 / directions
      for (let frame = 0; frame < troopFrames; frame++) {
        const { u, v, width, height, left, feet } = unitParts(art, d, frame)[0]
        ctx.save()
        ctx.beginPath()
        ctx.rect(u, v, width, height)
        ctx.clip()
        ctx.translate(u + left, v + feet)
        if (isFoot(art)) foot(ctx, sources.foot, art, race, angle, frame)
        else if (art === 'veteranGuard' || art === 'eliteGuard') elite(ctx, sources.elites, race, art, angle, frame)
        else specialist(ctx, sources.specialists, art, race, angle, frame)
        ctx.restore()
      }
    }
  }
  const copy = pixels(Math.max(...Object.values(sizes).map(size => size.width)), Math.max(...Object.values(sizes).map(size => size.height)))
  for (const art of recipes) {
    for (let frame = 0; frame < deathFrames; frame++) {
      const { u, v, width, height, left, feet } = unitDeath(art, frame)
      ctx.save()
      ctx.beginPath()
      ctx.rect(u, v, width, height)
      ctx.clip()
      ctx.globalAlpha = Math.min(1, (deathFrames - frame) / 3)
      if (isArmoredArt(art)) {
        ctx.translate(u + left, v + feet)
        fallenGuard(brush, frame, race, tiers[art])
      } else {
        const source = unitParts(art, frame < 2 ? 2 : 3, frame < 2 ? 6 : 0)[0]
        const rise = [1, .84, .60, .34, .27, .23][frame]
        const fall = [0, 1, 2, 4, 5, 5][frame]
        // Shear the collapsing body toward the floor while its feet stay planted.
        ctx.translate(u + left, v + feet)
        ctx.transform(1, 0, -fall / 14, rise, 0, 0)
        copy.ctx.clearRect(0, 0, width, height)
        copy.ctx.drawImage(canvas, source.u, source.v, width, height, 0, 0, width, height)
        ctx.drawImage(copy.canvas, 0, 0, width, height, -left, -feet, width, height)
      }
      ctx.restore()
    }
  }
  return canvas
}
