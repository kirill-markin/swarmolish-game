import type { Race } from '../src/content/races.ts'
import type { FieldArt } from '../src/rendering/unit-sheet.ts'

// The small Archer's largest idle drawing uses 188 of 160 px. Round up to 20%.
const maxScale = 1.2

// Existing idle drawings above the limit, by one-based column. Freeze each
// at its current ratio and remove its entry when replacing the drawing.
type IdleLimits = Partial<Record<FieldArt, Partial<Record<number, number>>>>
const idleLimits: Record<Race, IdleLimits> = {
  humans: {
    archerVeteran: { 6: 208/160, 7: 206/160, 8: 212/160, 9: 204/160 },
    medic: { 8: 198/160, 9: 196/160 },
    archerElite: { 3: 196/160, 4: 202/160, 6: 202/160, 7: 200/160 },
    engineer: { 8: 206/160, 9: 218/160 },
    eliteGuard: { 9: 464/384 },
  },
  demons: {
    infantryVeteran: { 6: 194/160, 7: 196/160, 8: 198/160, 9: 210/160 },
    archerVeteran: { 9: 198/160 },
    medic: { 7: 194/160, 9: 198/160 },
    infantryElite: { 8: 278/224, 9: 288/224 },
    archerElite: { 3: 208/160, 7: 216/160 },
    engineer: { 8: 216/160 },
    fast: { 7: 274/224 },
    eliteGuard: { 9: 464/384 },
    legendary: { 8: 538/448, 9: 586/448 },
  },
}

export function checkUnitDensity(race: Race, art: FieldArt, idleColumn: number | null, source: number, target: number) {
  const limit = idleColumn === null ? maxScale : idleLimits[race][art]?.[idleColumn] ?? maxScale
  if (target / source > limit) {
    const pose = idleColumn === null ? 'actions' : `idle column ${idleColumn}`
    throw new RangeError(`${race} ${art} ${pose} enlarges ${source}px to ${target}px. Draw at least ${Math.ceil(target / maxScale)}px per cell.`)
  }
}
