import type { Race } from './races.ts'

declare const slotBrand: unique symbol
export type UnitSlot = number & { readonly [slotBrand]: true }

// Saved battles use fixed 16-bit slot ranges. Append new factions without reordering.
const rosterWidth = 0x10000
export const armyRaces = ['demons', 'humans'] as const satisfies readonly Race[]

export function armySlot(race: Race, slot: UnitSlot): UnitSlot {
  return (armyRaces.indexOf(race) * rosterWidth + slot) as UnitSlot
}

export function armyUnit(id: UnitSlot) {
  const race = armyRaces[Math.floor(id / rosterWidth)]
  if (!race) throw new RangeError(`Invalid army slot ${id}`)
  return { race, slot: (id % rosterWidth) as UnitSlot }
}

export function swapArmySlot(id: UnitSlot): UnitSlot {
  const { race, slot } = armyUnit(id)
  return armySlot(race === 'demons' ? 'humans' : 'demons', slot)
}
