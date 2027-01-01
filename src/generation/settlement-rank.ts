import { metropolisSize, radii, settlement } from './settlement-size.ts'
import { mix, type Location } from './campaign-base.ts'
import { segmentDepth, segmentIndex } from './world-grid.ts'
import type { WorldSite } from './world-network.ts'
import { unitInterval, type waterways, type WorldRelief } from './world-relief.ts'
import { lavaDepth, type Ridge } from './world-scenery.ts'

type Kind = Location['kind']
export { settlement }
export type SettlementFootprint = Readonly<{ scale: keyof typeof radii, radius: number }>

type Waters = ReturnType<typeof waterways>

// Probe the natural shore before the world surface raises the settlement clearing.
function landQuality(site: WorldSite, relief: WorldRelief, water: Waters) {
  let low = Infinity, high = -Infinity, dry = 0
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4
    const x = site.x + Math.cos(angle) * radii.citadel, y = site.y + Math.sin(angle) * radii.citadel
    const z = relief.elevation(x, y), wet = water.wetness(x, y, z)
    if (wet < -12 && lavaDepth(relief, x, y, relief.inferno(x, y), wet) < -10) dry++
    low = Math.min(low, z)
    high = Math.max(high, z)
  }
  return dry / 8 * (1 - .5 * unitInterval((high - low) / 640))
}

export function rankSettlements(sites: readonly WorldSite[], routes: ReadonlyMap<number, ReadonlySet<WorldSite>>,
  spacing: ReadonlyMap<number, number>, relief: WorldRelief, water: Waters, ridges: readonly Ridge[]) {
  // Negative columns hold the reserved landmarks.
  const candidates = sites.filter(site => site.col >= 0).map(site => {
    const roads = routes.get(site.id)!.size
    const room = spacing.get(site.id)! / 2 - 144
    const land = landQuality(site, relief, water)
    const score = land + .24 * roads + .24 * mix(site.seed ^ 0x7bb3) / 2 ** 32
    return { site, roads, room, land, score }
  })
  const centers: WorldSite[] = []
  const distance = (site: WorldSite) => {
    let nearest = Infinity
    for (const other of centers) nearest = Math.min(nearest, Math.hypot(site.x - other.x, site.y - other.y))
    return nearest
  }
  const eligible = candidates.filter(c => c.room >= radii.citadel && c.roads >= 2 && c.land >= .65)
  eligible.sort((a, b) => b.score - a.score || a.site.id - b.site.id)
  for (const { site } of eligible) {
    if (distance(site) < 14000) continue
    centers.push(site)
    if (centers.length === 10) break
  }
  const ranked = candidates.map(({ site, room, roads, land }) => {
    const nearest = distance(site)
    if (!nearest) return { site, ...settlement('Citadel') }
    const influence = unitInterval(1 - nearest / 12000)
    const suitability = land * (.6 + .4 * Math.min(1, roads / 3))
    const roll = mix(site.seed ^ 0xd323) / 2 ** 32
    const variant = mix(site.seed ^ 0x4319) / 2 ** 32
    let kind: Kind
    if (room >= radii.city && roll < suitability * (.012 + .115 * influence)) {
      kind = variant < .3 ? 'Fortress' : 'City'
    } else if (room >= radii.town && roll < suitability * (.12 + .52 * influence)) {
      kind = variant < .14 ? 'Stronghold' : variant < .35 ? 'Castle' : 'Town'
    } else {
      kind = roll < .46 + .25 * influence + .15 * suitability ? 'Village' : 'Farmstead'
    }
    // Reserve at most half the gap. A sparse village can grow into a road hub
    // without changing the neighbor's buildable area or the world coastline.
    const potential = room >= radii.citadel + 48 && roads >= 2 && land >= .85 ? 128
      : room >= radii.city && roads >= 2 && land >= .65 ? 64
      : room >= radii.town && land >= .5 ? 32 : 16
    const capitalPotential = room >= radii.citadel + 48 && land >= .65 ? 128
      : room >= radii.city && land >= .5 ? 64 : 32
    return { site, ...settlement(kind), potential,
      ...(room >= radii.town && land >= .35 && capitalPotential > potential && { capitalPotential }) }
  })
  const cities = sites.filter(site => site.kind === 'Metropolis')
  const outposts = new Set<WorldSite>()
  const { reserve, spacing: minSpacing, radius } = metropolisSize(relief.layout)
  const rivers = segmentIndex(water.rivers, reserve, reserve)
  const mountains = segmentIndex(ridges.map(a => ({ a, b: a, radius: a.radius })), reserve, reserve)
  const small = new Set(ranked.filter(({ footprint }) => footprint.radius <= radii.town).map(r => r.site))
  const distanceTo = (a: WorldSite, b: WorldSite) => Math.hypot(a.x - b.x, a.y - b.y)
  const approachesTo = (site: WorldSite) => [...routes.get(site.id)!].filter(b =>
    b.race === site.race && distanceTo(site, b) <= (site.giant ? 4300 : 3200) && small.has(b)).sort((a, b) => distanceTo(site, a) - distanceTo(site, b))
  for (const city of cities) {
    for (const fort of approachesTo(city).slice(0, 4)) outposts.add(fort)
  }
  const options = candidates.flatMap(({ site, score }) => {
    const { x, y } = site
    if (!small.has(site) || spacing.get(site.id)! < minSpacing) return []
    const approaches = approachesTo(site)
    if (approaches.length < 2 || segmentDepth(x, y, rivers(x, y)) > -reserve) return []
    const rocks = mountains(x, y).filter(({ a }) => blocksMetropolis(a, site, reserve)).length
    return [{ site, approaches, score: score - rocks * 2 - distanceTo(site, approaches[1]) / 10000 }]
  }).sort((a, b) => b.score - a.score || a.site.id - b.site.id)

  // Keep the road graph and campaign addresses intact. Every approach fort is a settlement in its own right.
  const limit = cities.filter(site => site.giant).length + 3 + mix(relief.seed ^ 0x7d04) % 3
  while (cities.length < limit) {
    const available = options.filter(({ site }) => cities.every(c => distanceTo(site, c) >= 14000))
    const best = available.find(({ site }) => cities.every(c => c.race !== site.race)) ?? available[0]
    if (!best) break
    cities.push(best.site)
    for (const fort of best.approaches.slice(0, 4)) outposts.add(fort)
  }
  return ranked.map(rank => {
    const { site } = rank
    if (cities.includes(site)) return { site, kind: 'Metropolis' as const, footprint: { scale: 'metropolis' as const, radius } }
    if (outposts.has(site)) return { site, ...settlement('Outpost') }
    return rank
  })
}

export function blocksMetropolis(ridge: Ridge, site: WorldSite, reserve: number) {
  return Math.hypot(site.x - ridge.x, site.y - ridge.y) < reserve + ridge.radius
}
