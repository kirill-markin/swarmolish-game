import { atlasPlan, materializeWorld, planWorld } from './world-network.ts'
import { worldDistrict } from './world-settlements.ts'

self.onmessage = ({ data: seed }: MessageEvent<number>) => {
  const plan = planWorld(seed)
  self.postMessage({ ...atlasPlan(plan), capital: plan.capital, crossings: plan.crossings })
  const world = materializeWorld(plan)
  const sites = new Map(plan.sites.map(site => [site.id, site]))
  // Detail requests arrive after the initial plan. Only visible districts
  // need their full battle grid and building layout on the UI thread.
  self.onmessage = ({ data: id }: MessageEvent<number>) => {
    const site = sites.get(id)
    if (!site) throw new RangeError('Settlement outside the generated world.')
    self.postMessage({ id, level: worldDistrict(world, site) })
  }
}
