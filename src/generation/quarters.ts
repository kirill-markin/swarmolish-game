import { crossesCityWall, type CitySection } from '../city-wall.ts'
import type { CivilianSite, SiteRecipe } from '../content/building-art.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { siteSpec, type Level, type Point } from '../world.ts'
import { cityChannelClear } from './city-river.ts'
import type { Prop } from './neighborhood.ts'
import type { SettlementLot } from './settlement-lots.ts'
import type { WorldSite } from './world-network.ts'

type Quarter = { trades: CivilianSite[], props: Prop['kind'][] }
export const quarters: Partial<Record<SiteRecipe | 'keep', Quarter>> = {
  market: { trades: ['inn', 'bakery', 'market'], props: ['stall', 'sign'] },
  chapel: { trades: ['lodge', 'chapel', 'cottage'], props: ['planter'] },
  granary: { trades: ['bakery', 'granary', 'inn'], props: ['crate'] },
  smithy: { trades: ['granary', 'smithy', 'inn'], props: ['yard'] },
  abbey: { trades: ['chapel', 'lodge', 'chapel'], props: ['planter', 'bench'] },
  manor: { trades: ['lodge', 'chapel', 'lodge'], props: ['bench', 'planter', 'lamp'] },
  hospital: { trades: ['chapel', 'cottage', 'bakery'], props: ['bench', 'well', 'planter'] },
  workshop: { trades: ['smithy', 'granary', 'smithy'], props: ['crate', 'yard', 'crate'] },
  mill: { trades: ['granary', 'bakery', 'granary'], props: ['crate', 'fence'] },
  barracks: { trades: ['smithy', 'inn'], props: ['yard', 'crate'] },
  stables: { trades: ['inn', 'granary'], props: ['fence', 'yard'] },
  menagerie: { trades: ['granary', 'smithy'], props: ['fence', 'yard', 'fence'] },
  aviary: { trades: ['granary', 'lodge'], props: ['fence', 'crate'] },
}

const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const trades = ['market', 'chapel', 'granary', 'smithy'] as const

export function clearQuarterPath(site: WorldSite, a: Point, b: Point, margin: number) {
  const marker = site.landmark
  if (!marker) return true
  const center = { x: marker.x - site.x, y: marker.y - site.y }
  return distanceToSegmentSquared(center, a, b) > (marker.radius + margin) ** 2 && cityChannelClear(site, a, b, margin)
}

// Give each landmark a frontage before adding a second shop to any quarter.
export function quarterTrades(level: Level, lots: SettlementLot[], walls: CitySection[], site: WorldSite, budget: number) {
  const assigned = new Map<SettlementLot, CivilianSite>()
  const anchors: { point: Point, quarter: Quarter }[] = []
  function anchor(point: Point, art: SiteRecipe | 'keep') {
    const quarter = quarters[art]
    if (quarter) anchors.push({ point, quarter })
  }
  for (const lot of lots) {
    if (lot.trade) assigned.set(lot, lot.trade)
    if (lot.trade === 'market') anchor(lot, lot.trade)
  }
  if (assigned.size >= budget) return assigned
  const { bank, landmark, wards } = site
  const side = (p: Point) => bank ? p.x * bank.normal.x + p.y * bank.normal.y - bank.offset : 0
  // Give the waterfront a market, the mountain a shrine and the lava shore a smithy.
  const first = landmark?.kind === 'peak' ? 1 : landmark?.kind === 'lava' ? 3 : 0
  for (const [i, ward] of (wards ?? []).entries()) {
    const center = { x: ward.x - site.x, y: ward.y - site.y }
    if (anchors.some(a => squared(a.point, center) < 160 ** 2)) continue
    let best = ward.radius ** 2, chosen: SettlementLot | undefined
    for (const lot of lots) {
      const gap = squared(lot, center)
      if (gap < best && !assigned.has(lot)) {
        best = gap
        chosen = lot
      }
    }
    if (!chosen) continue
    const trade = trades[(first + i) % trades.length]
    assigned.set(chosen, trade)
    anchor(chosen, trade)
    if (assigned.size >= budget) return assigned
  }
  for (const [i, p] of [...level.buildings, ...level.towers].entries()) {
    anchor(p, siteSpec(level, i).art)
  }
  const depth = Math.max(0, ...anchors.map(a => a.quarter.trades.length))
  for (let i = 0; i < depth; i++) {
    for (const { point, quarter } of anchors) {
      const trade = quarter.trades[i]
      if (!trade) continue
      let nearest: SettlementLot | undefined
      let best = 224 ** 2
      for (const lot of lots) {
        const d = squared(lot, point)
        if (d >= best || assigned.has(lot) || side(lot) * side(point) < 0) continue
        let repeat = false
        for (const [other, art] of assigned) {
          if (art === trade && squared(lot, other) < 125 ** 2) {
            repeat = true
            break
          }
        }
        if (repeat || !clearQuarterPath(site, point, lot, 0) || crossesCityWall(walls, point, lot, 1)) continue
        nearest = lot
        best = d
      }
      if (nearest) assigned.set(nearest, trade)
      if (assigned.size >= budget) return assigned
    }
  }
  return assigned
}
