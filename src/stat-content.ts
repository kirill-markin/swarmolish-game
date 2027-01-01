import { buildingCatalogs } from './content/buildings.ts'
import { unitCatalogs } from './content/units.ts'
import type { Counts } from './battle-counts.ts'

// Catalog names are the original, locale-independent spelling in v1 files and analytics.
export function statContent(action: string, token: string) {
  if (action === 'hits') return
  const catalogs = action === 'destroyed' ? buildingCatalogs : unitCatalogs
  for (const catalog of Object.values(catalogs)) {
    const specs = 'byId' in catalog ? catalog.byId.values() : catalog.order
    for (const spec of specs) {
      if (spec.name === token || String(spec.contentId) === token) return spec
    }
  }
}

// Merge mixed-format counts without discarding unknown counters from older games.
function convert(entries: Iterable<[string, number]>, field: 'name' | 'contentId'): Counts {
  const result: Counts = new Map()
  for (const [key, count] of entries) {
    const parts = /^(summoned|killed|fallen|destroyed):(.+)$/.exec(key)
    const spec = parts && statContent(parts[1], parts[2])
    const id = spec ? parts[1] + ':' + spec[field] : key
    const sum = (result.get(id) ?? 0) + count
    if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(sum)) throw new Error('Invalid kingdom count ' + key)
    result.set(id, sum)
  }
  return result
}

export const readTotals = (entries: Iterable<[string, number]>) => convert(entries, 'contentId')
export const legacyTotals = (entries: Iterable<[string, number]>) => convert(entries, 'name')

// Projectiles and delayed attacks keep their combat role even after the attacker dies.
export function analyticsTotals(entries: Iterable<[string, number]>): Counts {
  const resolved: [string, number][] = []
  for (const [key, count] of entries) {
    const match = /^(damage|kills):(\d+)$/.exec(key)
    if (!match) {
      resolved.push([key, count])
      continue
    }
    const role = Number(match[2])
    const attackers = Object.values(unitCatalogs).flatMap(catalog => catalog.order.filter(unit => unit.combatRole === role))
    resolved.push([match[1] + ':' + (attackers.length === 1 ? attackers[0].name : 'other'), count])
  }
  return legacyTotals(resolved)
}
