import type { Location } from './campaign-base.ts'
import type { WorldSite } from './world-network.ts'

export const maxTownLevel = 512

// Each band corresponds to the typical rating of a district on that footprint.
export function townKind(level: number): Location['kind'] {
  if (level <= 2) return 'Farmstead'
  if (level <= 16) return 'Village'
  if (level <= 32) return 'Town'
  if (level <= 64) return 'City'
  if (level <= 128) return 'Citadel'
  return 'Metropolis'
}

const originalCapacity = { farm: 8, village: 16, town: 32, city: 64, citadel: 128, metropolis: maxTownLevel }

export function townCapacity(site: WorldSite) {
  const limit = originalCapacity[site.footprint.scale]
  if (site.floodedEdge) return site.footprint.scale === 'farm' ? 2 : limit
  if (site.cliff || site.bank || site.valley) return limit
  return Math.max(limit, site.potential ?? 0)
}
