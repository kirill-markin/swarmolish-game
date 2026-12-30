import { mix, type WorldLayout } from './campaign-base.ts'
import { worldCols, type WorldGrid } from './world-grid.ts'
import { drainage, waterways, worldRelief, type WaterGrid } from './world-relief.ts'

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
  if (layout !== 5) {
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
    if (hasMainland(relief.grid, (x, y, cell) => {
      const z = grid.heights[cell]
      return z >= shoreMargin && stillWater(x, y, z) < 0
    })) return { relief, grid }
  }
  throw new Error(`Cannot find a large starting landmass for campaign ${seed}`)
}

// The opening sketch can precede the planner. Later crops carry its selection.
export function campaignSurface(seed: number, grid: WaterGrid) {
  if (grid.layout === 5 && grid.terrainSeed === undefined) return campaignTerrain(seed, grid.layout).relief
  return worldRelief(seed, grid.layout, grid.terrainSeed ?? seed)
}
