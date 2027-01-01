import { climateBands } from '../content/biomes.ts'
import type { Race } from '../content/races.ts'
import type { Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import { giantReserve } from './settlement-size.ts'
import { segmentDepth, segmentIndex, worldCols, worldStep } from './world-grid.ts'
import type { drainage, waterways, WorldRelief } from './world-relief.ts'
import { lavaDepth } from './world-scenery.ts'

export const capitalSpacing = 3000

export function settlementBiome(relief: WorldRelief) {
  const bands = climateBands()
  return (x: number, y: number) => {
    const heat = relief.inferno(x, y) - .57
    return bands.findLast(b => heat >= b.heatAbove)!
  }
}

type Candidate = Point & { cell: number, race: Race, score: number }

// Sample one site per settlement block before ordinary towns claim the best land.
export function reserveCapitals(relief: WorldRelief, grid: ReturnType<typeof drainage>,
  stillWater: ReturnType<typeof waterways>['stillWater']): number[] | undefined {
  const { gridPoint, worldRows } = relief.grid
  const reach = giantReserve + 900
  const rivers = segmentIndex(grid.rivers, reach, reach)
  const biomeAt = settlementBiome(relief)
  const candidates: Candidate[] = []
  const margin = Math.ceil(capitalSpacing / worldStep)
  const ring = [5, -5, 5 * worldCols, -5 * worldCols, ...[4, -4].flatMap(d => [d + 4 * worldCols, d - 4 * worldCols])]
  for (let row = margin; row < worldRows - margin - 3; row += 4) {
    for (let col = margin; col < worldCols - margin - 3; col += 4) {
      const hash = mix(relief.seed ^ (row * worldCols + col) ^ 0x7331ef)
      const cell = (row + (hash & 3)) * worldCols + col + ((hash >>> 2) & 3)
      const z = grid.heights[cell]
      if (z < 72 || z > 3730) continue
      const { x, y } = gridPoint(cell)
      if (Math.hypot(x, y) < 17000) continue
      const bank = -segmentDepth(x, y, rivers(x, y))
      if (bank < giantReserve) continue
      const wet = stillWater(x, y, z)
      if (wet > -24 || lavaDepth(relief, x, y, relief.inferno(x, y), wet) > -10) continue
      const land = ring.filter(d => grid.heights[cell + d] > 72 && !grid.lake[cell + d]).length
      const river = Math.max(0, (reach - bank) / (reach - giantReserve))
      const score = land + river + hash / 2 ** 32
      candidates.push({ x, y, cell, race: biomeAt(x, y).occupant, score })
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.cell - b.cell)
  const selected: Candidate[] = []
  const available = (p: Candidate) => selected.every(q => Math.hypot(p.x - q.x, p.y - q.y) >= 14000)
  for (const race of new Set(climateBands().map(b => b.occupant))) {
    const capital = candidates.find(p => p.race === race && available(p))
    if (!capital) return
    selected.push(capital)
  }
  if (mix(relief.seed ^ 0x82f1) % 4 === 0) {
    const extra = candidates.find(available)
    if (extra) selected.push(extra)
  }
  return selected.map(p => p.cell)
}
