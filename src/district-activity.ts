import { engagementRadius } from './simulation/engagement.ts'
import { segmentIndex, worldStep } from './generation/world-grid.ts'
import { builtSite } from './generation/settlement-size.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import type { Point } from './world.ts'

// The largest metropolis and its neighbor fit in the search apron, even after rebuilding.
export function districtActivity(world: Kingdom, owned: ReadonlyMap<number, Location>) {
  const nearby = segmentIndex(world.plan.sites.map(a => ({ a, b: a, radius: 0 })), worldStep * 12, worldStep * 6)
  function around(point: Point, margin: number, sites: Set<Location>, enemiesOnly = false) {
    let found = false
    for (const { a } of nearby(point.x, point.y)) {
      if (world.scarred(a) || enemiesOnly && owned.has(a.id)) continue
      const { width, height } = world.bounds(a)
      if (Math.abs(point.x - a.x) > width / 2 + margin || Math.abs(point.y - a.y) > height / 2 + margin) continue
      sites.add(a)
      found = true
    }
    return found
  }

  // Patrols and ranged guards can meet across a border with no player troops present.
  function garrisons() {
    const sites = new Set<Location>()
    for (const id of owned.keys()) {
      const town = world.byId(id)!
      if (!town.town) continue
      const home = builtSite(town)
      for (const { a } of nearby(town.x, town.y)) {
        if (owned.has(a.id) || world.scarred(a)) continue
        const reach = home.footprint.radius + (home.outworkReserve ?? 0) + a.footprint.radius + (a.outworkReserve ?? 0) + worldStep
        if ((a.x - town.x) ** 2 + (a.y - town.y) ** 2 > reach ** 2) continue
        sites.add(town)
        sites.add(a)
      }
    }
    return sites
  }

  function combat(ids: readonly number[], reserves: readonly number[] = []) {
    const sites = new Set<Location>()
    for (const id of ids) {
      const site = world.byId(id)!
      if (world.scarred(site)) continue
      const { width, height } = world.bounds(site)
      around(site, Math.max(width, height) / 2 + engagementRadius, sites)
    }
    // Survivors in ruins and friendly towns need only wake near an enemy.
    for (const id of reserves) {
      const site = world.byId(id)!
      if (world.scarred(site)) continue
      const { width, height } = world.bounds(site)
      if (around(site, Math.max(width, height) / 2 + engagementRadius, sites, true)) sites.add(site)
    }
    return sites
  }

  return { around, garrisons, combat }
}
