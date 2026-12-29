import { mix, type Location } from './campaign-base.ts'
import { resolveSettings } from './dimensions.ts'
import { levelRoll } from './level-recipe.ts'
import type { WorldSite } from './world-network.ts'
import { unitInterval, type waterways, type WorldRelief } from './world-relief.ts'
import { lavaDepth } from './world-scenery.ts'

type Kind = Location['kind']
const scales = {
  Farmstead: 'farm', Village: 'village', Town: 'town', Castle: 'town', Stronghold: 'town',
  City: 'city', Fortress: 'city', Citadel: 'citadel',
} as const satisfies Record<Kind, string>

// Urban radius in ground units. The outer dry reserve and troop pursuit margin stay fixed.
const radii = { farm: 96, village: 156, town: 228, city: 300, citadel: 408 }
export type SettlementFootprint = Readonly<{ scale: keyof typeof radii, radius: number }>

export function settlement(kind: Kind) {
  const scale = scales[kind]
  return { kind, footprint: { scale, radius: radii[scale] } }
}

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

function rankedSettlement(site: WorldSite, kind: Kind) {
  // Fit the chosen tier inside the minimum battle crop without placing defenses.
  const { count } = resolveSettings(site.difficulty, levelRoll(site.seed, site.difficulty))
  const crop = count === 1 ? 264 : count === 2 ? 344 : 456
  const { footprint } = settlement(kind)
  return { site, kind, footprint: { ...footprint, radius: Math.min(footprint.radius, crop - 48) } }
}

export function rankSettlements(sites: readonly WorldSite[], degree: ReadonlyMap<number, number>,
  spacing: ReadonlyMap<number, number>, relief: WorldRelief, water: Waters) {
  const candidates = sites.map(site => {
    const roads = degree.get(site.id) ?? 0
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
  return candidates.map(({ site, room, roads, land }) => {
    const nearest = distance(site)
    if (!nearest) return rankedSettlement(site, 'Citadel')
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
    return rankedSettlement(site, kind)
  })
}
