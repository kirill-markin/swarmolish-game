import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import { districtSquare } from './settlement-squares.ts'
import { bankPoint } from './settlement-land.ts'
import type { Approach } from './settlement-roads.ts'
import type { SettlementLot } from './settlement-lots.ts'
import type { WorldSite } from './world-network.ts'

export function growth(site: WorldSite) {
  if (site.kind === 'Outpost') return 'compact'
  if (site.bank) return 'waterfront'
  if (site.cliff) return 'pass'
  if (site.valley) return 'ribbon'
  const pick = mix(site.seed ^ 0x7da241) % 100
  switch (site.footprint.scale) {
    case 'farm': return pick < 20 ? 'outlying' : 'compact'
    case 'village': return pick < 45 ? 'compact' : pick < 65 ? 'ribbon' : pick < 85 ? 'outlying' : 'twin'
    case 'town':
    case 'city': return pick < 30 ? 'compact' : pick < 54 ? 'ribbon' : pick < 80 ? 'twin' : 'outlying'
    case 'metropolis':
    case 'citadel': return 'compact'
  }
}

const origin = { x: 0, y: 0 }
const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

// Grow the long street along the river or the principal trade route. The keep occupies one bank.
export function openStreets(site: WorldSite, edge: number, roads: Approach[]) {
  const pattern = growth(site)
  const { bank, seed } = site
  const rural = site.kind === 'Village' || site.kind === 'Farmstead'
  const route = site.valley ? { x: 1, y: 0 } : roads[0] ?? { x: Math.cos(seed), y: Math.sin(seed) }
  const length = Math.hypot(route.x, route.y)
  const axes = bank ?? { normal: { x: route.y / length, y: -route.x / length }, offset: 0, crossing: false }
  const at = (u: number, v: number) => bankPoint(axes, u, v)
  const streets: Street[] = []
  const nodes: Point[] = []
  function join(a: Point, b: Point, kind: Street['kind']) {
    if (squared(a, b) < 1e-12) return
    const radius = kind === 'lane' ? 6 : rural ? 8 : kind === 'main' ? 13 : 10
    const surface = kind === 'lane' ? 'trail' : rural ? 'dirt' : kind === 'main' ? 'paving' : 'gravel'
    streets.push({ a, b, radius, surface, kind })
  }
  const u = bank ? bank.offset - 48 : 72
  const plaza = at(u, 0)
  nodes.push(plaza)
  const ends: Point[] = []
  const busy = mix(seed ^ 0x5612) & 1 ? 1 : -1
  for (const sign of [-1, 1]) {
    const along = sign * edge * (.38 + mix(seed + sign) % 9 / 100)
    const bend = at(bank ? u - 16 : 68 + (seed % 29), along)
    const reach = bank || site.valley ? .79 : sign === busy ? .86 : .54 + mix(seed) % 17 / 100
    const end = at(bank ? u - 14 : 32 + mix(seed + sign) % 56, sign * edge * reach)
    join(plaza, bend, 'main')
    if (sign === busy && !bank && !site.valley && site.kind !== 'Farmstead' && mix(seed) % 3) {
      streets.push(districtSquare(bend, end, rural ? 23 : seed % 2 ? 40 : 30))
    } else join(bend, end, 'secondary')
    ends.push(bend)
    nodes.push(bend, end)
    if (pattern === 'twin' || !rural && pattern !== 'ribbon') {
      const square = at(-edge * (sign > 0 ? .43 : .31), along)
      join(bend, square, 'secondary')
      join(square, at(-edge * .56, sign * edge * .63), 'lane')
      join(square, at(-edge * .55, sign * edge * .19), 'lane')
      nodes.push(square)
    }
  }
  if (bank?.crossing) {
    const landing = at(bank.offset + 48, 0)
    join(plaza, landing, 'main')
    const extent = Math.sqrt((edge - 32) ** 2 - (bank.offset + 64) ** 2)
    for (const sign of [-1, 1]) join(landing, at(bank.offset + 60, sign * extent), 'secondary')
  }
  if (pattern === 'outlying') {
    const turn = at(-edge * .39, edge * .41)
    join(ends[1], turn, 'lane')
    join(turn, at(-edge * .79, edge * .24), 'lane')
  }
  const connections = roads.map((road, i) => {
    let junction: Point | undefined
    for (const p of nodes) {
      if ((!junction || squared(road, p) < squared(road, junction)) && distanceToSegmentSquared(origin, p, road) >= 60 ** 2) junction = p
    }
    if (!junction) {
      junction = at(-80, 0)
      const corner = at(-80, edge * .41)
      join(ends[1], corner, 'secondary')
      join(corner, junction, 'secondary')
      nodes.push(corner, junction)
    }
    join(junction, { x: road.x, y: road.y }, i ? 'secondary' : 'main')
    return { junction, approaches: [road] }
  })
  return { streets, plaza, connections }
}

// Rank once at generation. Preserve producer-sized parcels and leave real gaps between clusters.
export function growLots(site: WorldSite, lots: SettlementLot[], streets: Street[], edge: number, interiorBias: number) {
  const style = growth(site)
  if (style === 'compact') return lots
  const bank = site.bank
  const axis = streets.find(s => s.kind === 'main')!
  const dx = axis.b.x - axis.a.x, dy = axis.b.y - axis.a.y
  const length = Math.hypot(dx, dy)
  const yards = streets.filter(s => s.kind === 'lane').map(s => s.b)
  const far = yards.sort((a, b) => squared(b, origin) - squared(a, origin))[0]
  function score(p: SettlementLot) {
    if (bank) return Math.abs(Math.abs(p.x * bank.normal.x + p.y * bank.normal.y - bank.offset) - 90)
    const across = Math.abs((p.x - axis.a.x) * dy - (p.y - axis.a.y) * dx) / length
    if (style === 'ribbon') return across
    if (style === 'twin') {
      const along = ((p.x - axis.a.x) * dx + (p.y - axis.a.y) * dy) / length
      return Math.hypot(Math.abs(along) - edge * .44, across)
    }
    if (style === 'pass') return Math.abs(p.y - 36)
    return Math.hypot(p.x, p.y)
  }
  const ordered = lots.map(lot => ({ lot, score: score(lot) + (lot.suburb ? interiorBias * .3 : lot.bend ? -interiorBias * .4 : 0) }))
    .sort((a, b) => (style === 'twin' ? Number(a.lot.suburb) - Number(b.lot.suburb) : 0)
      || b.lot.radius - a.lot.radius || a.score - b.score).map(p => p.lot)
  const remote = bank?.crossing ? ordered.filter(p => p.x * bank.normal.x + p.y * bank.normal.y > bank.offset)
    : style === 'outlying' && far ? ordered.filter(p => squared(p, far) < 108 ** 2) : []
  if (remote.length) {
    const group = new Set(remote.slice(0, bank ? Math.max(2, Math.floor(ordered.length / 5)) : 2))
    const local = ordered.filter(p => !group.has(p))
    let i = 1
    for (const p of group) {
      local.splice(i, 0, p)
      i += 3
    }
    return local
  }
  return ordered
}
