import { swapArmySlot, type UnitSlot } from '../content/army-slots.ts'
import { stride } from '../world-core.ts'
import type { SavedHorde } from './battle-horde.ts'

export function swapSlotKeys(values: Partial<Record<UnitSlot, number>>) {
  const swapped: Record<number, number> = {}
  for (const [id, value] of Object.entries(values)) {
    if (value === undefined) throw new RangeError('Missing saved unit value.')
    swapped[swapArmySlot(Number(id) as UnitSlot)] = value
  }
  return swapped
}

// Both legacy Human-first saves and Debug swaps exchange the two 16-bit slot ranges.
export function swapSavedSlots(saved: SavedHorde): SavedHorde {
  const { magic, local } = saved
  const units = saved.units.slice()
  for (let i = 5; i < units.length; i += stride) units[i] = swapArmySlot(units[i] as UnitSlot)
  return {
    ...saved, units, maxHp: swapSlotKeys(saved.maxHp),
    local: local && { ...local, ready: swapSlotKeys(local.ready) },
    magic: magic && { ...magic, corpses: magic.corpses.map(c => ({ ...c, slot: swapArmySlot(c.slot) })) },
  }
}

export function resetSwappedTroops(saved: SavedHorde): SavedHorde {
  const units = saved.units.slice()
  for (let i = 4; i < units.length; i += stride) units[i] = -1
  return { ...saved, units, shields: new Uint8Array(saved.shields.length), formations: undefined, airborne: [], landings: new Map() }
}
