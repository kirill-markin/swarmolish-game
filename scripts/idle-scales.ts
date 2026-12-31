import type { Race } from '../src/content/races.ts'
import type { UnitArt } from '../src/content/units.ts'

// Percent of the source cell size, in idle sheet order. Match heads, gear and
// mounts to the moving figure. The height lost by folding limbs is intentional.
type Scales = readonly [
  south: number, southeast: number, east: number, northeast: number, north: number,
  sitSE: number, sitNE: number, lieSE: number, lieNE: number,
]

const standard: Scales = [100, 100, 100, 100, 100, 100, 100, 100, 100]

export const idleScales: Record<Race, Record<UnitArt, Scales>> = {
  humans: {
    worker: [100, 103, 106, 105, 100,  113, 109,  125, 124],
    infantry: [ 98, 100, 102, 100,  96,  108, 104,  111, 111],
    archer: [104, 107, 108, 110, 108,  112, 115,  130, 128],
    medic: [100, 100, 100, 100, 100,  107, 107,  112, 111],
    engineer: standard,
    fast: [100, 100,  95, 100, 103,  100, 100,   84,  83],
    flier: standard,
    legendary: standard,
  },
  demons: {
    worker: [103,  89,  87,  97, 103,  115, 110,  100, 111],
    infantry: [100, 100, 110, 103, 104,  126, 128,  134, 138],
    archer: [ 96, 100, 102, 102, 100,  108, 105,  106, 113],
    medic: [ 92,  96, 100,  95,  96,  110, 110,  120, 131],
    engineer: standard,
    fast: [100,  91,  89, 102, 107,  113, 118,  100, 115],
    flier: [103, 100, 103, 106, 107,  116, 120,  108, 128],
    legendary: standard,
  },
}
