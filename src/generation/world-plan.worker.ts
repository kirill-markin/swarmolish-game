import { atlasPlan, materializeWorld, planWorld } from './world-network.ts'
import { worldDistrict } from './world-settlements.ts'

self.onmessage = ({ data: seed }: MessageEvent<number>) => {
  const plan = planWorld(seed)
  const atlas = atlasPlan(plan)
  self.postMessage({ sites: atlas.sites, roads: atlas.roads, capital: plan.capital, crossings: plan.crossings })
  const world = materializeWorld(plan)
  const sites = new Map(plan.sites.map(site => [site.id, site]))
  self.onmessage = ({ data }: MessageEvent<number | MessagePort>) => {
    if (data instanceof MessagePort) {
      data.postMessage(atlas)
      data.close()
      return
    }
    const id = data
    const site = sites.get(id)
    if (!site) throw new RangeError('Settlement outside the generated world.')
    self.postMessage({ id, level: worldDistrict(world, site) })
  }
}
