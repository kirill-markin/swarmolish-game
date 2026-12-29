import { random } from '../random.ts'
import { tile } from '../terrain.ts'
import type { Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import { clearingGrove, farmTrees } from './opening-level.ts'
import type { WorldSurface } from './world-network.ts'

export type GroundLot = Point & { radius: number }
export const groveSpacing = 4 * tile
export const groveClearance = 86
type WorldTree = Point & {
  inferno: boolean, pine: boolean, variant: number, growth: number
  clearing?: true
  base: Point & { size: number }
}

function groveHash(seed: number, col: number, row: number) {
  return mix(seed ^ Math.imul(col, 8397643) ^ Math.imul(row, 4808153))
}

export function worldTrees(world: WorldSurface, left: number, top: number, right: number, bottom: number,
  lots: readonly GroundLot[], footpaths: (x: number, y: number) => number, spacing: number, version: number) {
  const result: WorldTree[] = []
  if (left < clearingGrove.width && top < clearingGrove.height &&
    right > -clearingGrove.width && bottom > -clearingGrove.height) {
    for (const tree of farmTrees(world.seed, version)) {
      if (tree.x < left || tree.x >= right || tree.y < top || tree.y >= bottom) continue
      if (spacing > groveSpacing && (version < 18 || tree.variant < 28)) continue
      result.push({ ...tree, clearing: true, growth: 0, base: { x: tree.x, y: tree.y, size: tile } })
    }
  }
  for (let row = Math.floor(top / spacing); row <= Math.floor(bottom / spacing); row++) {
    for (let col = Math.floor(left / spacing); col <= Math.floor(right / spacing); col++) {
      // Each coarser cell picks one of its four children recursively, so
      // zooming in only adds roots to the set sampled at the previous scale.
      let cellX = col, cellY = row
      for (let span = spacing; span > groveSpacing; span /= 2) {
        const child = groveHash(world.seed, cellX, cellY)
        cellX = cellX * 2 + (child & 1)
        cellY = cellY * 2 + ((child >>> 12) & 1)
      }
      const roll = random(mix(world.seed ^ Math.imul(cellX, 73856093) ^ Math.imul(cellY, 19349663)))
      const x = cellX * groveSpacing + roll(4) * tile + tile / 2
      const y = cellY * groveSpacing + roll(4) * tile + tile / 2
      if (x + 4 < left || x - 4 >= right || y + 4 < top || y - 4 >= bottom) continue
      if (Math.abs(x) < 384 && Math.abs(y) < 264) continue
      if (version >= 18 && (x / clearingGrove.width) ** 2 + (y / clearingGrove.height) ** 2 < 1) continue
      const z = world.relief.elevation(x, y)
      if (z < 20 || world.rockAt(x, y, 16)) continue
      const rain = world.relief.moisture(x, y, z), warmth = world.relief.temperature(x, y, z)
      const heat = world.relief.inferno(x, y)
      const inferno = heat > .27 + roll(62) / 100
      const grove = world.relief.vegetation(x, y)
      const patch = world.relief.smooth(x / 179 + 63, y / 151 - 24)
      const cover = (inferno ? .39 + grove * 1.15 : .24 + grove * 1.55 + rain * .52 - Math.max(0, .22 - warmth))
        + .43 * patch
      if (cover < .47 + roll(45) / 100) {
        if (!lots.length || groveHash(world.seed, cellX, cellY) % 100 >= 11 ||
          !lots.some(lot => Math.hypot(x - lot.x, y - lot.y) < lot.radius + 157)) continue
      }
      const wet = world.water.wetness(x, y, z)
      if (wet > -19 || world.fire(x, y, heat, wet) > -5) continue
      const road = -world.roadAt(x, y), path = -footpaths(x, y)
      if (road < 30 || path < 21) continue
      let clearing = Infinity
      for (const lot of lots) {
        const dx = x - lot.x, dy = y - lot.y
        if (dx * dx + dy * dy > (lot.radius + groveClearance) ** 2) continue
        clearing = Math.min(clearing, Math.hypot(dx, dy) - lot.radius)
      }
      if (clearing <= 22) continue
      const room = Math.min(road, path + 9, -wet * 2, clearing + 8)
      const wild = Math.hypot(x, y) > 850
      const pine = wild && world.relief.smooth(x / 940, y / 750 + 33) + .64 - warmth > (roll(100) - 74) / 100
      const variant = roll(30)
      const vigor = (cover - .66) * 7.5 + (inferno ? .53 : 0) + roll(150) / 100 - .5
      const mature = roll(100) < 36 ? 3 : 4
      const limit = world.rockAt(x, y, 44) ? 1 : mature
      const growth = version === 16 || !wild ? 0 : Math.max(0, Math.floor(Math.min(limit, vigor, (room - 30) / 14)))
      const core = growth >= 3
      // Only the dense interior fills its whole patch. Break up rows of
      // crowns while keeping each root inside the area it obstructs.
      const west = cellX * groveSpacing, north = cellY * groveSpacing
      const rootX = core ? x + roll(9) - 4 : x
      const rootY = core ? y + roll(9) - 4 : y
      if (rootX < left || rootX >= right || rootY < top || rootY >= bottom) continue
      const base = core ? { x: west + tile / 2, y: north + tile / 2, size: groveSpacing }
        : { x, y, size: tile }
      result.push({ x: rootX, y: rootY, inferno, pine, variant, growth, base })
    }
  }
  return result
}
