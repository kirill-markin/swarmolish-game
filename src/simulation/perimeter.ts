import { radius } from '../world-core.ts'
import type { createGrid } from './grid.ts'

// Block one sector on either side of an attacker, covering a diameter in each direction.
const sectorWidth = 4 * radius / 3

export function createPerimeter(reach: number) {
  const size = Math.ceil(2 * Math.PI * reach / sectorWidth)
  const flow = new Int8Array(size)

  function sector(dx: number, dy: number): number {
    return Math.floor((Math.atan2(dy, dx) / (2 * Math.PI) + 0.5) * size) % size
  }

  function update(grid: ReturnType<typeof createGrid>, units: Float32Array, x: number, y: number): void {
    flow.fill(0)
    const attackers = grid.within(units, x, y, reach)
    let occupied = false
    for (const i of attackers) {
      if (grid.inAir(i) || grid.transparent(i)) continue
      occupied = true
      const k = sector(x - units[i], y - units[i + 1])
      flow[(k + size - 1) % size] = flow[k] = flow[(k + 1) % size] = 1
    }
    if (!occupied) return
    const start = flow.indexOf(0)
    if (start < 0) {
      flow.fill(0)
      return
    }
    // Split each occupied arc toward the openings at its two ends.
    let left = start
    for (let right = start + 1; right <= start + size; right++) {
      if (flow[right % size]) continue
      for (let i = left + 1; i < right; i++) flow[i % size] = i - left <= right - i ? -1 : 1
      left = right
    }
  }

  function direction(dx: number, dy: number, distance: number): number {
    return distance <= reach + 6 * radius ? flow[sector(dx, dy)] : 0
  }

  return { reach, update, direction }
}
