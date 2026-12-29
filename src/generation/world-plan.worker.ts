import type { Point } from '../world.ts'
import { tile } from '../terrain.ts'
import { worldVersion } from './opening-level.ts'
import { gridIndex } from './world-grid.ts'
import { groveSpacing, worldTrees } from './world-trees.ts'
import { atlasPlan, materializeWorld, planWorld } from './world-network.ts'
import { approachGround, worldDistrict, type BattleGround } from './world-settlements.ts'

self.onmessage = ({ data: seed }: MessageEvent<number>) => {
  const plan = planWorld(seed)
  const atlas = atlasPlan(plan)
  self.postMessage({ sites: atlas.sites, roads: atlas.roads, capital: plan.capital, crossings: plan.crossings })
  const world = materializeWorld(plan)
  const sites = new Map(plan.sites.map(site => [site.id, site]))
  self.onmessage = ({ data }: MessageEvent<number | MessagePort
    | { approach: number, id: number, arena: BattleGround } | { probe: number, point: Point, radius: number }>) => {
    if (data instanceof MessagePort) {
      data.postMessage(atlas)
      data.close()
      return
    }
    if (typeof data !== 'number' && 'probe' in data) {
      const { probe, point: { x, y }, radius } = data
      const wet = world.water.wetness(x, y, world.relief.elevation(x, y))
      const dry = world.bridgeAt(x, y) >= radius || (wet <= -radius &&
        world.fire(x, y, world.relief.inferno(x, y), wet) < -radius && !world.rockAt(x, y, radius))
      const margin = groveSpacing + radius
      const open = gridIndex(x, y) >= 0 && dry && !worldTrees(world, x - margin, y - margin, x + margin, y + margin,
        [], () => -Infinity, groveSpacing, worldVersion).some(({ base }) => {
          const left = base.x - tile / 2, top = base.y - tile / 2
          return x + radius > left && x - radius < left + base.size && y + radius > top && y - radius < top + base.size
        })
      self.postMessage({ probe, open })
      return
    }
    const id = typeof data === 'number' ? data : data.id
    const site = sites.get(id)
    if (!site) throw new RangeError('Settlement outside the generated world.')
    if (typeof data !== 'number') {
      self.postMessage({ approach: data.approach, ground: approachGround(world, site, data.arena) })
      return
    }
    self.postMessage({ id, level: worldDistrict(world, site) })
  }
}
