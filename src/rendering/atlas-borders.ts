import type { Kingdom } from '../generation/campaign.ts'
import { shore } from '../generation/roads.ts'
import type { Point } from '../world.ts'

function edgeCost(world: Kingdom, x: number, y: number) {
  const z = world.height(x, y)
  const bank = Math.abs(world.river(x, y) + 2) / 9
  const shoreland = Math.abs(z - shore - .04) / .16
  const foothill = Math.abs(z - .33) / .20
  const treeline = Math.abs(world.forest(x, y) - .19) * 4
  const obstruction = Math.max(0, z - .48, shore - z) * 3.2
  return Math.min(1, bank, shoreland, foothill, treeline) + obstruction
}

export function boundaryCorner(world: Kingdom, corner: Point) {
  let best = corner, cost = edgeCost(world, corner.x, corner.y)
  for (const dy of [-16, -8, 0, 8, 16]) {
    for (const dx of [-16, -8, 0, 8, 16]) {
      const drift = Math.hypot(dx, dy)
      if (!drift || drift > 17) continue
      const x = corner.x + dx, y = corner.y + dy
      const score = edgeCost(world, x, y) + drift / 49
      if (score < cost) {
        cost = score
        best = { x, y }
      }
    }
  }
  return best
}

export function boundary(world: Kingdom, from: Point, to: Point) {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const dx = (to.x - from.x) / length, dy = (to.y - from.y) / length
  const steps = Math.max(2, Math.ceil(length / 6))
  const offsets = [-35, -28, -21, -14, -7, 0, 7, 14, 21, 28, 35]
  const center = 5
  const parents: number[][] = []
  let previous = offsets.map(offset => offset === 0 ? 0 : Infinity)
  for (let i = 1; i < steps; i++) {
    const distance = length * i / steps
    const limit = Math.min(distance, length - distance) * .58
    const links: number[] = []
    previous = offsets.map((offset, index) => {
      if (Math.abs(offset) > limit) return Infinity
      const x = from.x + dx * distance - dy * offset
      const y = from.y + dy * distance + dx * offset
      let best = Infinity
      for (let j = Math.max(0, index - 1); j < Math.min(offsets.length, index + 2); j++) {
        const cost = previous[j] + (j === index ? 0 : .22)
        if (cost < best) {
          best = cost
          links[index] = j
        }
      }
      return best + edgeCost(world, x, y) + Math.abs(offset) / 84
    })
    parents.push(links)
  }
  const offsetsOnEdge = [0]
  let index = center
  for (let i = steps - 1; i > 0; i--) {
    offsetsOnEdge.unshift(offsets[index])
    index = parents[i - 1][index]
  }
  offsetsOnEdge.unshift(0)
  return offsetsOnEdge.map((offset, i) => {
    if (!i) return from
    if (i === steps) return to
    const distance = length * i / steps
    const eased = (offsetsOnEdge[i - 1] + 2 * offset + offsetsOnEdge[i + 1]) / 4
    return { x: from.x + dx * distance - dy * eased, y: from.y + dy * distance + dx * eased }
  })
}
