import { defenderUnit, type SettlementUnit } from '../content/creatures.ts'
import { unitElevation, type Level } from '../world.ts'
import { guardBar } from './soldier.ts'
import { unitTop } from './unit-sheet.ts'

export function guardBarOffset(creature: SettlementUnit, airborne: boolean | undefined): number {
  return unitElevation(creature.movement, airborne) + unitTop(creature.id) + guardBar.height + 2 * guardBar.border + 4
}

export function airborneGuardOverhang({ guards, race }: Level): number {
  let overhang = 0
  for (const { creature } of guards) {
    const defender = defenderUnit(creature, race)
    if (defender.movement.kind === 'flight') overhang = Math.max(overhang, guardBarOffset(defender, true))
  }
  return overhang
}
