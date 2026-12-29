import type { UnitArt } from '../content/units.ts'

export const portraitSize = 40

// Source strips follow visual roles. Catalog slots can move independently.
export const figureColumn: Record<UnitArt, number> = {
  worker: 0, infantry: 1, archer: 2, infantryVeteran: 3, archerVeteran: 4, medic: 5,
  infantryElite: 6, archerElite: 7, engineer: 8, fast: 9, flier: 10, guard0: 11,
  guard1: 12, veteranGuard: 12, guard2: 13, eliteGuard: 13, legendary: 14,
}
