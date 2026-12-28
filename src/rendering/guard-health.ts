import { defenderUnit, type SettlementUnit } from '../content/creatures.ts'
import { unitFor } from '../content/units.ts'
import { unitElevation, type Level } from '../world.ts'
import { badgeSize } from './sheet.ts'
import { bar, guardBar } from './soldier.ts'
import { unitTop } from './unit-sheet.ts'

export const chargeBadgeOverhang = badgeSize + 2
export const chargeSourceBadgeOffset = 15
export type HealthOverlay = { x: number, barTop: number, buffed?: 'barracks' | 'arsenal', charged?: boolean }

export function clearGuardBar(guard: HealthOverlay, top: number, other: HealthOverlay, meter: typeof bar): number {
  const offset = other.x - guard.x
  const gap = (meter.width + guardBar.width) / 2 + 6
  if (offset >= gap + (guard.buffed ? badgeSize : 0) || -offset >= gap + (other.buffed ? badgeSize : 0)) return top
  const height = guardBar.height + 7 + 3 * (Number(!!guard.buffed) + Number(!!other.buffed))
  const above = height + (other.charged ? chargeBadgeOverhang : 0)
  const below = height + (guard.charged ? chargeBadgeOverhang : 0)
  if (top <= other.barTop - above || top >= other.barTop + below) return top
  return other.barTop - above
}

export function clearChargeSourceBadge(guard: HealthOverlay, top: number, source: HealthOverlay): number {
  const offset = source.x - guard.x
  const side = guardBar.width / 2 + guardBar.border
  const right = guard.buffed ? guardBar.width / 2 + 13 + badgeSize / 2 : side
  if (offset >= right + badgeSize / 2 || -offset >= side + badgeSize / 2) return top

  const center = source.barTop - chargeSourceBadgeOffset
  const guardHeight = guard.buffed ? 7 + badgeSize / 2 : guardBar.height + 2 * guardBar.border
  const above = center - badgeSize / 2 - guardHeight
  const below = center + badgeSize / 2 + (guard.charged ? chargeBadgeOverhang : 0)
  return top <= above || top >= below ? top : above
}

export function guardBarOffset(creature: SettlementUnit, airborne: boolean | undefined): number {
  return unitElevation(creature.movement, airborne) + unitTop(creature.art ?? unitFor(creature.race, creature.id).art) + guardBar.height + 2 * guardBar.border + 4
}

export function airborneGuardOverhang({ guards, race }: Level): number {
  let overhang = 0
  for (const { creature } of guards) {
    const defender = defenderUnit(creature, race)
    if (defender.movement.kind === 'flight') overhang = Math.max(overhang, guardBarOffset(defender, true))
  }
  return overhang
}
