import { mix, type WorldLayout } from './campaign-base.ts'
import { reserveCapitals } from './capitals.ts'
import { metropolisSize } from './settlement-size.ts'
import { segmentDepth, worldCols, worldStep, type WorldGrid } from './world-grid.ts'
import { drainage, waterways, worldRelief, type WaterGrid, type WorldRelief } from './world-relief.ts'

export const westernVillage = { x: -1152, y: 48 }
export type OpeningSites = { city: number, farm: number, villages?: [number, number] }
export const villageSpacing = 1000

// Keep the opening in the first local overview, with the farm away from the city.
function openingSites(relief: WorldRelief, grid: WaterGrid, stillWater: ReturnType<typeof waterways>['stillWater']): OpeningSites | undefined {
  const { reserve, spacing } = metropolisSize(relief.layout)
  const reach = 7 * worldStep
  const rivers = grid.rivers.filter(({ a }) => Math.hypot(a.x, a.y) < reach + reserve + worldStep)
  const candidates = []
  const origin = relief.grid.gridIndex(0, 0)
  for (let i = -6; i < 6; i++) {
    for (let j = -7; j < 7; j++) {
      const cell = origin + j * worldCols + i
      const { x, y } = relief.grid.gridPoint(cell)
      const radius = Math.hypot(x, y)
      const village = Math.hypot(x - westernVillage.x, y - westernVillage.y)
      if (radius < 1400 || radius > reach || village < villageSpacing) continue
      const z = relief.elevation(x, y)
      if (z < 72 || stillWater(x, y, z) > -15) continue
      const bank = -segmentDepth(x, y, rivers)
      if (bank < 614) continue
      const score = mix(relief.seed ^ cell) / 2 ** 32 - relief.inferno(x, y)
      candidates.push({ x, y, cell, bank, score, space: Math.min(radius, village) })
    }
  }
  candidates.sort((a, b) => b.score - a.score)
  for (const city of candidates) {
    if (city.space < spacing || city.bank < reserve) continue
    const farm = candidates.find(p => p.x * city.x + p.y * city.y < 0)
    if (!farm) continue
    if (relief.layout < 13) return { city: city.cell, farm: farm.cell }
    const villages = candidates.filter(p => Math.hypot(p.x - city.x, p.y - city.y) >= spacing
      && Math.hypot(p.x - farm.x, p.y - farm.y) >= villageSpacing)
    for (const small of villages) {
      const large = villages.find(p => Math.hypot(p.x - small.x, p.y - small.y) >= villageSpacing)
      if (large) return { city: city.cell, farm: farm.cell, villages: [small.cell, large.cell] }
    }
  }
}

// Count inland cells sharing an edge. A sandbar or diagonal touch on the
// planning grid can disappear at battle scale.
function hasMainland(grid: WorldGrid, inland: (x: number, y: number, cell: number) => boolean) {
  const minimum = 3072
  const queue = [grid.gridIndex(0, 0)]
  const seen = new Uint8Array(worldCols * grid.worldRows)
  seen[queue[0]] = 1
  let land = 0
  for (const cell of queue) {
    const { x, y } = grid.gridPoint(cell)
    if (!inland(x, y, cell)) continue
    if (++land === minimum) return true
    grid.gridNeighbors(cell, (next, distance) => {
      if (distance !== 1 || seen[next]) return
      seen[next] = 1
      queue.push(next)
    })
  }
  return false
}

export function campaignTerrain(seed: number, layout: WorldLayout) {
  if (layout < 5) {
    const relief = worldRelief(seed, layout, seed)
    return { relief, grid: drainage(relief) }
  }
  const shoreMargin = 200
  for (let i = 0; i < 128; i++) {
    const relief = worldRelief(seed, layout, i === 0 ? seed : mix(seed ^ Math.imul(i, 0x9e3779b9)))
    // Reject offshore starts before building the full drainage graph.
    if (!hasMainland(relief.grid, (x, y) => relief.elevation(x, y) >= shoreMargin)) continue
    const grid = drainage(relief)
    const { stillWater } = waterways(relief, { ...grid, rivers: [] }, 0)
    if (!hasMainland(relief.grid, (x, y, cell) => {
      const z = grid.heights[cell]
      return z >= shoreMargin && stillWater(x, y, z) < 0
    })) continue
    if (layout <= 6) return { relief, grid }
    const opening = openingSites(relief, grid, stillWater)
    if (!opening) continue
    if (layout < 10) return { relief, grid, opening }
    const capitals = reserveCapitals(relief, grid, stillWater)
    if (capitals) return { relief, grid, opening, capitals }
  }
  throw new Error(`Cannot fit the campaign landmarks on suitable land for seed ${seed}`)
}

// The opening sketch can precede the planner. Later crops carry its selection.
export function campaignSurface(seed: number, grid: WaterGrid) {
  if (grid.layout >= 5 && grid.terrainSeed === undefined) return campaignTerrain(seed, grid.layout).relief
  return worldRelief(seed, grid.layout, grid.terrainSeed ?? seed)
}
