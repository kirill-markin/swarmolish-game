import type { UnitArt } from '../content/units.ts'

export const portraitSize = 40

// Source strips follow visual roles. Catalog slots can move independently.
export const figureColumn: Record<UnitArt, number> = {
  worker: 0, infantry: 1, archer: 2, medic: 3, engineer: 4, fast: 5, flier: 6, legendary: 7,
}
