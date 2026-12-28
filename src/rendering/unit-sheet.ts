import type { Race } from '../content/races.ts'
import { unit, unitFor, unitOrder, type Power, type UnitId } from '../content/units.ts'
import type { GuardSnapshot } from '../world.ts'
import { paintArchers } from './archer.ts'
import { deathFrames } from './effects.ts'
import { armor, armorRow, fallenGuard, guardFrame, headFrame, heads, paintSquires } from './guard.ts'
import { pixels } from './pixels.ts'
import { portraitSize } from './portrait-size.ts'
import { paintInfantry } from './soldier.ts'
import { directions, idleFrame, troopFrames } from './troop.ts'
import { foot, type FootId } from './unit-foot.ts'
import { model } from './unit-projection.ts'
import { legendary, runner, wings } from './unit-specialists.ts'
import { archangel, hellguard, knight, sovereign } from './unit-elites.ts'

export const unitPageWidth = 4096
const guardSpace = { u: armor.u, v: 0, width: directions * armor.width, height: heads.v + heads.size }
export type UnitFrame = Readonly<{ u: number, v: number, width: number, height: number, left: number, feet: number }>
type UnitSize = Pick<UnitFrame, 'width' | 'height' | 'feet'>
type Rect = Pick<UnitFrame, 'u' | 'v' | 'width' | 'height'>
const sizes = {
  [unit.worker]: { width: 48, height: 46, feet: 35 },
  [unit.infantry]: { width: 44, height: 45, feet: 33 },
  [unit.archer]: { width: 36, height: 36, feet: 28 },
  [unit.infantryVeteran]: { width: 56, height: 51, feet: 43 },
  [unit.archerVeteran]: { width: 36, height: 45, feet: 37 },
  [unit.infantryElite]: { width: 60, height: 56, feet: 49 },
  [unit.archerElite]: { width: 44, height: 53, feet: 44 },
  [unit.medic]: { width: 34, height: 42, feet: 35 },
  [unit.engineer]: { width: 52, height: 44, feet: 36 },
  [unit.fast]: { width: 80, height: 65, feet: 48 },
  [unit.flier]: { width: 66, height: 77, feet: 60 },
  [unit.greatswordVeteran]: { width: 108, height: 102, feet: 81 },
  [unit.greatswordElite]: { width: 102, height: 116, feet: 86 },
  [unit.legendary]: { width: 96, height: 107, feet: 82 },
} as const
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

const animated = new Map<UnitId, UnitFrame>()
const falling = new Map<UnitId, UnitFrame>()
function packFrames(id: UnitId, size: UnitSize, columns: number, rows: number, frames: Map<UnitId, UnitFrame>) {
  const { u, v } = pack(size.width * columns, size.height * rows)
  frames.set(id, { ...size, u, v, left: size.width / 2 })
}

const spriteOrder = [unit.medic, unit.worker, unit.infantryVeteran, unit.greatswordElite, unit.archer,
  unit.greatswordVeteran, unit.archerVeteran, unit.engineer, unit.legendary, unit.infantry, unit.fast,
  unit.flier, unit.archerElite, unit.infantryElite] as const
for (const id of spriteOrder) packFrames(id, sizes[id], directions, troopFrames, animated)
for (const id of unitOrder) packFrames(id, sizes[id as keyof typeof sizes] ?? armoredDeath, deathFrames, 1, falling)
export const unitPageHeight = Math.max(...blocks.map(({ v, height }) => v + height))

function unitAttackFrame(power: Power, tick: number) {
  // Archers release a shot before the reported impact. The cast and swing poses peak on contact.
  const contact = power.shape === 'arrow' ? power.impactTick - power.flightTicks : power.impactTick
  const age = tick - contact
  if (age < 0) return tick < contact / 2 ? 4 : 5
  return age < 3 ? 6 : age < 7 ? 7 : 0
}

export function usesGuardFrames(id: UnitId): boolean {
  return !animated.has(id)
}

export function unitAnimationFrame(id: UnitId, state: Pick<GuardSnapshot, 'x' | 'y' | 'idleTicks' | 'runPhase' | 'attackTick'>, power: Power, tick: number): number {
  if (usesGuardFrames(id)) return guardFrame(state, power, tick)
  if (state.attackTick >= 0) return unitAttackFrame(power, state.attackTick)
  return state.runPhase < 0 ? idleFrame(state.x, state.y, state.idleTicks) : Math.floor(state.runPhase / 3)
}

const frames = new Map<UnitId, readonly (readonly [UnitFrame, UnitFrame?])[]>()
for (const id of unitOrder) {
  const tile = animated.get(id)
  const count = tile ? troopFrames : armor.frames
  frames.set(id, Array.from({ length: count * directions }, (_, index): readonly [UnitFrame, UnitFrame?] => {
    const direction = index % directions, frame = Math.floor(index / directions)
    if (tile) return [{ ...tile, u: tile.u + direction * tile.width, v: tile.v + frame * tile.height }]
    const head = headFrame(direction * Math.PI * 2 / directions, frame, directions)
    const row = armorRow(frame)
    return [
      { u: armor.u + direction * armor.width, ...row, width: armor.width, left: armor.width / 2, feet: armor.feet },
      { u: head.u, v: head.v, width: head.size, height: head.size, left: -head.x, feet: -head.y },
    ]
  }))
}

const unitTops = new Map([...frames].map(([id, poses]) =>
  [id, Math.max(...poses.map(([body, head]) => Math.max(body.feet, head?.feet ?? 0)))]))

export function unitTop(id: UnitId): number {
  return unitTops.get(id)!
}

export function unitParts(id: UnitId, direction: number, frame: number): readonly [UnitFrame, UnitFrame?] {
  return frames.get(id)![frame * directions + direction]
}

export function unitFrame(id: UnitId, direction: number, frame: number, part: 0 | 1): UnitFrame {
  return unitParts(id, direction, frame)[part]!
}

export function unitDeath(id: UnitId, frame: number): UnitFrame {
  const tile = falling.get(id)!
  return { ...tile, u: tile.u + tile.width * frame }
}

const starterBody = animated.get(unit.worker)!
const starterFall = falling.get(unit.worker)!
const starterHeight = starterBody.height * troopFrames
export const starterFrames = { body: starterBody, fall: starterFall, height: starterHeight, portraitX: deathFrames * starterFall.width }

export function unitPortraits(race: Race, atlas: OffscreenCanvas): OffscreenCanvas {
  const { canvas, ctx } = pixels(portraitSize * unitOrder.length, portraitSize)
  for (const id of unitOrder) {
    const parts = unitParts(id, 2, 0)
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
    if (right < 0) throw new RangeError(`Missing portrait frame for ${race} unit ${id}`)
    const cropW = right - left + 1, cropH = bottom - top + 1
    const scale = (portraitSize - 2) / Math.max(cropW, cropH)
    const w = Math.round(cropW * scale), h = Math.round(cropH * scale)
    ctx.drawImage(composite.canvas, left, top, cropW, cropH,
      id * portraitSize + Math.floor((portraitSize - w) / 2), portraitSize - h - 1, w, h)
  }
  return canvas
}
export function unitAtlas(race: Race) {
  const brush = pixels(unitPageWidth, unitPageHeight)
  const { canvas, ctx } = brush
  paintSquires(brush, directions, race)
  for (const [id, tile] of animated) {
    if (race === 'humans' && id === unit.infantry) {
      paintInfantry(brush, tile.u, tile.v, tile.width, tile.height, tile.feet)
      continue
    }
    if (race === 'humans' && id === unit.archer) {
      paintArchers(brush, directions, tile.u, tile.v, tile.width, tile.height, tile.feet)
      continue
    }
    const { appearance } = unitFor(race, id)
    for (let d = 0; d < directions; d++) {
      const angle = d * Math.PI * 2 / directions
      for (let frame = 0; frame < troopFrames; frame++) {
        const { u, v, width, height, left, feet } = unitFrame(id, d, frame, 0)
        ctx.save()
        ctx.beginPath()
        ctx.rect(u, v, width, height)
        ctx.clip()
        ctx.translate(u + left, v + feet)
        const facing = model(brush, angle)
        if (id === unit.greatswordVeteran) (race === 'humans' ? knight : hellguard)(facing, frame)
        else if (id === unit.greatswordElite) (race === 'humans' ? archangel : sovereign)(facing, frame)
        else if (id === unit.fast) runner(facing, race, frame)
        else if (id === unit.flier) wings(facing, race, frame)
        else if (id === unit.legendary) legendary(facing, race, frame)
        else foot(facing, id as FootId, race, appearance.height, frame)
        ctx.restore()
      }
    }
  }
  const copy = pixels(sizes[unit.greatswordVeteran].width, sizes[unit.greatswordElite].height)
  for (const id of unitOrder) {
    const { appearance } = unitFor(race, id)
    for (let frame = 0; frame < deathFrames; frame++) {
      const { u, v, width, height, left, feet } = unitDeath(id, frame)
      ctx.save()
      ctx.beginPath()
      ctx.rect(u, v, width, height)
      ctx.clip()
      ctx.globalAlpha = Math.min(1, (deathFrames - frame) / 3)
      if (appearance.kind === 'armoredGuard') {
        ctx.translate(u + left, v + feet)
        fallenGuard(brush, frame, race, appearance.tier)
      } else {
        const source = unitFrame(id, frame < 2 ? 2 : 3, frame < 2 ? 6 : 0, 0)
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
