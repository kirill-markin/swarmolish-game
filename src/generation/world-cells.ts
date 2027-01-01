import { ground, type Ground } from '../content/ground.ts'
import { tile } from '../terrain.ts'
import { worldStep } from './world-grid.ts'
import type { WorldSurface } from './world-network.ts'

const side = worldStep / tile

// Cache only natural obstacles. Lowland color, groves and recorded overrides belong to the crop.
export function worldCells(world: WorldSurface) {
  const pages = new Map<number, Uint8Array>()
  function sample(x: number, y: number) {
    if (world.bridgeAt(x, y) > 4) return ground.grass
    const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
    if (wet > -5) return ground.water
    if (world.fire(x, y, world.relief.inferno(x, y), wet) > 0) return ground.lava
    return world.rockAt(x, y, 0) ? ground.mountain : ground.grass
  }

  return (left: number, top: number, width: number, height: number, lowland: Ground) => {
    const cells: Ground[] = []
    // Legacy crops can be offset by half a cell in either axis.
    const phase = Number(left % tile !== 0) + 2 * Number(top % tile !== 0)
    for (let y = top + tile / 2; y < top + height; y += tile) {
      const row = Math.floor(y / worldStep)
      for (let x = left + tile / 2; x < left + width;) {
        const col = Math.floor(x / worldStep)
        const key = (row * 65536 + col) * 4 + phase
        let page = pages.get(key)
        if (!page) {
          if (pages.size >= 512) pages.delete(pages.keys().next().value!)
          page = new Uint8Array(side * side)
          pages.set(key, page)
        }
        let j = Math.floor((y - row * worldStep) / tile) * side + Math.floor((x - col * worldStep) / tile)
        const end = Math.min((col + 1) * worldStep, left + width)
        for (; x < end; x += tile) {
          let kind = page[j] ||= sample(x, y)
          if (kind === ground.mountain && world.rockAt !== world.originalRockAt && !world.rockAt(x, y, 0)) {
            kind = page[j] = ground.grass
          }
          cells.push(kind === ground.grass ? lowland : kind as Ground)
          j++
        }
      }
    }
    return cells
  }
}
