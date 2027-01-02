import { unitName } from './locale/en/units.ts'
import { summonEffect } from './locale/en/tools.ts'
import type { Race } from './content/races.ts'
import { unitCatalogs, unitFor, type UnitSlot } from './content/units.ts'
import { portraitOffset, starterFrames } from './rendering/unit-sheet.ts'
import { portraitSize } from './rendering/portrait-size.ts'
import { stepMs } from './world.ts'

export type Portraits = Readonly<{ race: Race, bitmap: ImageBitmap, starter: boolean }>

export function secondsLeft(ticks: number): number {
  return Math.max(0, Math.ceil(ticks / Math.round(1000 / stepMs)))
}

export function recruitDescription(race: Race, id: UnitSlot, description: string) {
  const unit = unitFor(race, id)
  const effect = summonEffect(description, secondsLeft(unit.spawnCooldownTicks), secondsLeft(unit.deathCooldownTicks ?? 0))
  return { name: unitName(unit), effect }
}

export function portrait({ race, bitmap, starter }: Portraits, slot: UnitSlot) {
  const catalog = unitCatalogs[race]
  if (starter && slot !== catalog.opening.starter) throw new RangeError(`The ${race} starter sheet has no portrait for slot ${slot}`)
  const opening = starter ? starterFrames(catalog) : undefined
  const x = opening ? 0 : portraitOffset(catalog, slot)
  const y = opening?.height ?? 0
  const icon = document.createElement('canvas')
  icon.width = icon.height = portraitSize
  icon.setAttribute('aria-hidden', 'true')
  icon.getContext('2d')!.drawImage(bitmap, x, y, portraitSize, portraitSize, 0, 0, portraitSize, portraitSize)
  return icon
}
