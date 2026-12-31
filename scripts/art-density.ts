import type { Race } from '../src/content/races.ts'
import type { FieldArt } from '../src/rendering/unit-sheet.ts'

// The small Archer's largest idle drawing uses 188 of 160 px. Round up to 20%.
const maxScale = 1.2

// Existing idle drawings above the limit, by one-based column. Freeze each
// at its current ratio and remove its entry when replacing the drawing.
type IdleLimits = Partial<Record<FieldArt, Partial<Record<number, number>>>>
const idleLimits: Record<Race, IdleLimits> = {
  humans: { medic: { 8: 198/160, 9: 196/160 } },
  demons: {
    infantry: { 8: 278/224, 9: 288/224 },
    fast: { 7: 274/224 },
  },
}

export function checkUnitDensity(race: Race, art: FieldArt, idleColumn: number | null, source: number, target: number) {
  const limit = idleColumn === null ? maxScale : idleLimits[race][art]?.[idleColumn] ?? maxScale
  if (target / source > limit) {
    const pose = idleColumn === null ? 'actions' : `idle column ${idleColumn}`
    throw new RangeError(`${race} ${art} ${pose} enlarges ${source}px to ${target}px. Draw at least ${Math.ceil(target / maxScale)}px per cell.`)
  }
}
