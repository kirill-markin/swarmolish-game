import type { Race } from './races.ts'
import type { UnitContentId } from './units.ts'

// Published v2 slots, in wire order. V1 saved only slot 1 and added its frontline prerequisite on migration.
const publishedSlots = {
  humans: Object.freeze([10863, 15602, 44593, 25633, 22558, 34883, 51580, 61883, 12834, 27681, 63995, 42086, 10685, 54907, 23455]),
  demons: Object.freeze([2172, 9467, 18792, 38723, 48734, 6804, 59492, 17978, 32273, 40609, 40796, 49744, 20775, 62685, 10687]),
} as const satisfies Readonly<Record<Race, readonly number[]>>

export function legacyUnitContentId(race: Race, slot: number): UnitContentId | undefined {
  if (Number.isInteger(slot) && slot >= 0) return publishedSlots[race][slot] as UnitContentId | undefined
}
