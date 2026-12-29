import type { Race } from '../src/content/races.ts'
import type { UnitArt } from '../src/content/units.ts'

// Percent of the source cell size, in idle sheet order. Match heads, gear and
// mounts to the moving figure. The height lost by folding limbs is intentional.
type Scales = readonly [
  south: number, southeast: number, east: number, northeast: number, north: number,
  sitSE: number, sitNE: number, lieSE: number, lieNE: number,
]

export const idleScales: Record<Race, Record<UnitArt, Scales>> = {
  humans: {
    worker:          [100, 103, 106, 105, 100,  113, 109,  125, 124],
    infantry:        [100, 103, 108, 104, 100,  109, 102,  122, 116],
    archer:          [104, 107, 108, 110, 108,  112, 115,  130, 128],
    infantryVeteran: [ 96, 100, 100, 100,  98,  109, 105,  107, 109],
    archerVeteran:   [104, 103, 105, 104, 105,  118, 117,  120, 116],
    medic:           [100, 100, 100, 100, 100,  107, 107,  112, 111],
    infantryElite:   [ 98, 100, 102, 100,  96,  108, 104,  111, 111],
    archerElite:     [100, 100, 102, 105, 100,  105, 104,  118, 118],
    engineer:        [100, 100, 102, 105, 104,  107, 106,  117, 124],
    fast:            [100, 100, 100, 100, 105,  100, 100,   82,  81],
    flier:           [100, 100, 100, 100, 100,  108, 104,  107, 116],
    guard0:          [106, 108, 108, 105, 103,  116, 113,  118, 116],
    veteranGuard:    [100, 100,  95, 100, 103,  100, 100,   84,  83],
    eliteGuard:      [103, 104, 106, 105, 104,  113, 112,  117, 121],
    legendary:       [ 83,  94, 100,  98,  82,  104, 108,  115, 115],
  },
  demons: {
    worker:          [103,  89,  87,  97, 103,  115, 110,  100, 111],
    infantry:        [ 98, 100, 100, 100, 100,  108, 111,  113, 117],
    archer:          [100, 100, 100, 103, 100,  106, 111,  115, 121],
    infantryVeteran: [ 98, 100, 107, 109, 103,  110, 111,  113, 119],
    archerVeteran:   [ 96, 100, 102, 102, 100,  108, 105,  106, 113],
    medic:           [ 94,  98, 100, 100,  96,  109, 110,  100, 112],
    infantryElite:   [100, 100, 110, 103, 104,  126, 128,  134, 138],
    archerElite:     [ 95,  98, 108,  95,  97,  119, 113,  119, 131],
    engineer:        [100,  94, 100,  98, 100,  109, 108,  123, 130],
    fast:            [100,  91,  89, 102, 107,  113, 118,  100, 115],
    flier:           [103, 100, 103, 106, 107,  116, 120,  108, 128],
    guard0:          [105, 105, 106, 104, 105,  109, 109,  102, 116],
    veteranGuard:    [100, 102, 106, 103, 100,  110, 109,  114, 121],
    eliteGuard:      [100, 103, 104, 100, 100,  105, 106,  118, 121],
    legendary:       [ 92,  96, 100,  95,  96,  110, 110,  120, 131],
  },
}
