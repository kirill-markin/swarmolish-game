import type { Race } from './content/races.ts'
import { unitCatalogs, unitFor, type UnitSlot } from './content/units.ts'
import { portraitOffset, starterFrames } from './rendering/unit-sheet.ts'
import { portraitSize } from './rendering/portrait-size.ts'
import { stepMs } from './world.ts'

export type Portraits = Readonly<{ race: Race, bitmap: ImageBitmap, starter: boolean }>

export function secondsLeft(ticks: number): number {
  return Math.max(0, Math.ceil(ticks * stepMs / 1000))
}

export function recruitDescription(race: Race, id: UnitSlot, job: string | undefined) {
  const { name, appearance, job: catalogJob, spawnCooldownTicks } = unitFor(race, id)
  const description = job ?? catalogJob ?? appearance.silhouette
  const cooldown = secondsLeft(spawnCooldownTicks)
  return { name, effect: cooldown ? `${description} ${cooldown}s summon cooldown.` : description }
}

export function portrait({ race, bitmap, starter }: Portraits, slot: UnitSlot) {
  const catalog = unitCatalogs[race]
  if (starter && slot !== catalog.opening.starter) throw new RangeError(`The ${race} starter sheet has no portrait for slot ${slot}`)
  const opening = starter ? starterFrames(catalog) : undefined
  const x = opening ? opening.portraitX : portraitOffset(catalog, slot)
  const y = opening?.height ?? 0
  const icon = document.createElement('canvas')
  icon.width = icon.height = portraitSize
  icon.setAttribute('aria-hidden', 'true')
  icon.getContext('2d')!.drawImage(bitmap, x, y, portraitSize, portraitSize, 0, 0, portraitSize, portraitSize)
  return icon
}
