import type { Race } from './content/races.ts'
import { unitFor, type UnitId } from './content/units.ts'
import { unitPortrait } from './rendering/unit-sheet.ts'
import { stepMs } from './world.ts'

export function secondsLeft(ticks: number): number {
  return Math.max(0, Math.ceil(ticks * stepMs / 1000))
}

export function recruitDescription(race: Race, id: UnitId) {
  const { name, job, spawnCooldownTicks } = unitFor(race, id)
  const cooldown = secondsLeft(spawnCooldownTicks)
  return { name, effect: cooldown ? `${job} ${cooldown}s summon cooldown.` : job }
}

export function portrait(_sheet: HTMLCanvasElement, race: Race, id: UnitId) {
  const icon = document.createElement('canvas')
  icon.width = icon.height = 24
  icon.setAttribute('aria-hidden', 'true')
  unitPortrait(race, id, icon.getContext('2d')!)
  return icon
}
