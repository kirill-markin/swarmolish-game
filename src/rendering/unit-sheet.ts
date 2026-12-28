import type { GuardSnapshot } from '../world.ts'
import type { Race } from '../content/races.ts'
import { actionFrame, unitArt, type Power, type UnitArt, type UnitCatalog, type UnitSlot } from '../content/units.ts'
import { paintArchers } from './archer.ts'
import { deathFrames } from './effects.ts'
import { armor, guardFrame, armorRow, fallenGuard, headFrame, heads, paintGuards } from './guard.ts'
import { pixels } from './pixels.ts'
import { portraitSize } from './portrait-size.ts'
import { paintInfantry } from './soldier.ts'
import { directions, idleFrame, troopFrames } from './troop.ts'
import { foot, type FootArt } from './unit-foot.ts'
import { model } from './unit-projection.ts'
import { legendary, runner, wings } from './unit-specialists.ts'
import { archangel, hellguard, knight, sovereign } from './unit-elites.ts'

export const unitPageWidth = 4096
const guardSpace = { u: armor.u, v: 0, width: directions * armor.width, height: heads.v + 3 * heads.size }
export type UnitFrame = Readonly<{ u: number, v: number, width: number, height: number, left: number, feet: number }>
type UnitSize = Pick<UnitFrame, 'width' | 'height' | 'feet'>
type Rect = Pick<UnitFrame, 'u' | 'v' | 'width' | 'height'>
type GuardArt = 'guard0' | 'guard1' | 'guard2'
type AnimatedArt = Exclude<UnitArt, GuardArt>

const sizes = {
  worker: { width: 48, height: 46, feet: 35 },
  infantry: { width: 44, height: 45, feet: 33 },
  archer: { width: 36, height: 36, feet: 28 },
  infantryVeteran: { width: 56, height: 51, feet: 43 },
  archerVeteran: { width: 36, height: 45, feet: 37 },
  infantryElite: { width: 60, height: 56, feet: 49 },
  archerElite: { width: 44, height: 53, feet: 44 },
  medic: { width: 34, height: 42, feet: 35 },
  engineer: { width: 52, height: 44, feet: 36 },
  fast: { width: 80, height: 65, feet: 48 },
  flier: { width: 66, height: 77, feet: 60 },
  veteranGuard: { width: 108, height: 102, feet: 81 },
  eliteGuard: { width: 102, height: 116, feet: 86 },
  legendary: { width: 96, height: 107, feet: 82 },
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

const spriteOrder: readonly AnimatedArt[] = ['medic', 'worker', 'infantryVeteran', 'eliteGuard', 'archer',
  'veteranGuard', 'archerVeteran', 'engineer', 'legendary', 'infantry', 'fast', 'flier', 'archerElite', 'infantryElite']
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

export function unitPortraits(catalog: UnitCatalog, atlas: OffscreenCanvas): OffscreenCanvas {
  const { race, order } = catalog
  const { canvas, ctx } = pixels(portraitSize * order.length, portraitSize)
  for (const [index, { slot, art }] of order.entries()) {
    const parts = unitParts(art, 2, 0)
    const [body, head] = parts
    const originX = Math.max(body.left, head?.left ?? 0)
    const originY = Math.max(body.feet, head?.feet ?? 0)
    const width = originX + Math.max(body.width - body.left, head ? head.width - head.left : 0)
    const height = originY + Math.max(body.height - body.feet, head ? head.height - head.feet : 0)
    const composite = pixels(width, height)
    for (const part of parts) {
      if (!part) continue
      const { u, v, width, height, left, feet } = part
      composite.ctx.drawImage(atlas, u, v, width, height, originX - left, originY - feet, width, height)
    }
    const { data } = composite.ctx.getImageData(0, 0, width, height)
    let left = width, top = height, right = -1, bottom = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!data[(y * width + x) * 4 + 3]) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
    if (right < 0) throw new RangeError(`Missing portrait frame for ${race} unit slot ${slot} with artwork ${art}`)
    const cropW = right - left + 1, cropH = bottom - top + 1
    const scale = (portraitSize - 2) / Math.max(cropW, cropH)
    const w = Math.round(cropW * scale), h = Math.round(cropH * scale)
    ctx.drawImage(composite.canvas, left, top, cropW, cropH,
      index * portraitSize + Math.floor((portraitSize - w) / 2), portraitSize - h - 1, w, h)
  }
  return canvas
}
// The paint dimensions belong to the recipe and are shared by all units that use it.
const footHeights: Readonly<Record<FootArt, readonly [number, number]>> = {
  worker: [17, 10], infantry: [21, 21], archer: [21, 21], infantryVeteran: [27, 26],
  archerVeteran: [30, 27], infantryElite: [33, 34], archerElite: [32, 34], medic: [28, 25], engineer: [30, 29],
}

export function unitAtlas({ race, order }: UnitCatalog) {
  const brush = pixels(unitPageWidth, unitPageHeight)
  const { canvas, ctx } = brush
  const recipes = new Set(order.map(({ art }) => art))
  if ([...recipes].some(isArmoredArt)) paintGuards(brush, directions, race)
  for (const art of recipes) {
    if (isArmoredArt(art)) continue
    const tile = animated.get(art)!
    if (race === 'humans' && art === 'infantry') {
      paintInfantry(brush, tile.u, tile.v, tile.width, tile.height, tile.feet)
      continue
    }
    if (race === 'humans' && art === 'archer') {
      paintArchers(brush, directions, tile.u, tile.v, tile.width, tile.height, tile.feet)
      continue
    }
    for (let d = 0; d < directions; d++) {
      const angle = d * Math.PI * 2 / directions
      for (let frame = 0; frame < troopFrames; frame++) {
        const { u, v, width, height, left, feet } = unitParts(art, d, frame)[0]
        ctx.save()
        ctx.beginPath()
        ctx.rect(u, v, width, height)
        ctx.clip()
        ctx.translate(u + left, v + feet)
        const facing = model(brush, angle)
        if (art === 'veteranGuard') (race === 'humans' ? knight : hellguard)(facing, frame)
        else if (art === 'eliteGuard') (race === 'humans' ? archangel : sovereign)(facing, frame)
        else if (art === 'fast') runner(facing, race, frame)
        else if (art === 'flier') wings(facing, race, frame)
        else if (art === 'legendary') legendary(facing, race, frame)
        else if (art in footHeights) {
          const recipe = art as FootArt
          foot(facing, recipe, race, footHeights[recipe][Number(race === 'demons')], frame)
        }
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
