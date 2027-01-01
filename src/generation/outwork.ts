import { cityClearance, citySectionAt, citySections, crossesCityWall, sideStart } from '../city-wall.ts'
import { materialFor, materialId } from '../content/materials.ts'
import { diagonalStep, type CityWall, type Outwork } from '../fort.ts'
import { random } from '../random.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import { dryStreet } from './settlement-roads.ts'
import { inDistrict, wantsOutwork } from './settlement-size.ts'
import type { SettlementLot } from './settlement-lots.ts'
import type { WorldSite } from './world-network.ts'

type Dry = (point: Point, margin: number) => boolean
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)

// Mirror the yard across the north-south axis so the two producers always face into open space.
export function outworkLots(fort: Outwork, street: number): SettlementLot[] {
  const size = fort.columns
  const mirror = citySectionAt(fort, fort.gates[0]).vertical ? 1 : -1
  const point = (along: number, across: number) => ({
    x: fort.center.x + mirror * (along - across), y: fort.center.y + along + across,
  })
  const depth = size === 5 ? 32 : size === 7 ? 42 : 54
  const end = size === 5 ? 23 : size === 7 ? 34 : 56
  function lot(along: number, across: number, radius: number): SettlementLot {
    return { ...point(along, across), street, frontage: point(along, 0), radius, suburb: true }
  }
  const lots: SettlementLot[] = [
    { ...lot(-end, -depth, 22), battery: 'watchtower' },
    { ...lot(end, depth, 22), battery: 'bombard' },
    { ...lot(-end, depth, 22), trade: 'smithy' },
  ]
  if (size >= 7) lots.push({ ...lot(end, -depth, 30), battery: 'barracks' })
  if (size >= 9) lots.push({ ...lot(0, depth, 22), battery: 'bombard' }, { ...lot(0, -depth, 22), battery: 'watchtower' })
  return lots
}

export function fortifiedSuburb(site: WorldSite, city: CityWall, streets: Street[], edge: number, dry: Dry) {
  const fortified = !!(site.fortified && city.bastion)
  if (!city.garrison || city.cliff || !fortified && !wantsOutwork(site)) return
  const roll = random(site.seed ^ 0xa2e8c)
  const count = fortified ? (site.giant ? 3 : 1) + roll(2) : 1
  const forts: Outwork[] = []
  const yards: Street[] = []
  const walls = citySections(city)
  let routes = streets
  for (let i = 0; i < count; i++) {
    const next = placeYard(site, city, walls, routes, edge, dry, forts, roll, fortified)
    if (!next) break
    forts.push(next.outwork)
    routes = next.routes
    yards.push(next.yard)
  }
  if (!forts.length) return
  const [outwork, ...additionalOutworks] = forts
  const cityWall = { ...city, outwork, ...(additionalOutworks.length && { additionalOutworks }) }
  // The final streets own the reserved lots of the forts in perimeter order.
  return { cityWall, streets: [...routes, ...yards] }
}

function placeYard(site: WorldSite, city: CityWall, walls: ReturnType<typeof citySections>, streets: Street[], edge: number, dry: Dry,
  forts: Outwork[], roll: ReturnType<typeof random>, fortified: boolean) {
  const size = fortified ? 7 + 2 * roll(2) : city.bastion ? [5, 7, 7, 9][roll(4)] : site.kind === 'Citadel' && roll(2) ? 7 : 5
  const branches = new Set(streets.filter(s => s.kind === 'lane' && cityClearance(city, s.a.x, s.a.y) < -16))
  const through = streets.filter(s => !branches.has(s))
  const start = roll(64)
  for (let spans = size; spans >= 5; spans -= 2) {
    const half = diagonalStep * spans / 2
    const cuts = [0, 1 + roll(spans === 5 ? 1 : 2), 0, roll(2)]
    const material = !fortified && spans === 5 ? materialId.wood : materialId.stone
    const maxHp = Math.round(city.maxHp * materialFor(material).hpScale / materialFor(city.material).hpScale)
    // The farthest corner must stay inside the regional road cut.
    for (let i = 0; i < 64; i++) {
      const angle = (start + 23 * i) * Math.PI / 32
      const dx = Math.cos(angle), dy = Math.sin(angle)
      const reach = 2 * half * Math.max(Math.abs(dx), Math.abs(dy))
      // Keep the forts between the gates and the outer neighborhoods.
      const limit = fortified ? Math.min(edge, 1580) : edge
      const radius = Math.sqrt((limit - 6) ** 2 - 4 * half ** 2 + reach ** 2) - reach - (city.bastion ? roll(145) : 0)
      const center = { x: Math.round(dx * radius), y: Math.round(dy * radius) }
      if (forts.some(yard => distance(center, yard.center) < 820)) continue
      if (!inDistrict(site, center, half * 2)) continue
      if (cityClearance(city, center.x, center.y) > -half * Math.SQRT2 - 20) continue
      if (through.some(s => distanceToSegmentSquared(center, s.a, s.b) < (half * Math.SQRT2 + s.radius + 6) ** 2)) continue
      const outline = { center, columns: spans, rows: spans, cuts, profile: 3 as const }
      const ring = citySections({ ...outline, material, maxHp, gateMaxHp: Math.floor(.56 * maxHp), gates: [], posts: [] })
      if (ring.some(p => cityClearance(city, p.x, p.y) > -24 || !dry(p, 24))
        || through.some(s => crossesCityWall(ring, s.a, s.b, s.radius))) continue
      // Replace only the residential branches covered by the new yard. Branches
      // are laid from the road outward, so a removed bend also removes its spurs.
      const removed = new Set<Point>()
      const retained = streets.filter(s => {
        if (!branches.has(s) || !removed.has(s.a) && !crossesCityWall(ring, s.a, s.b, s.radius)) return true
        removed.add(s.b)
        return false
      })
      const forks = [...new Set(retained.flatMap(s => [s.a, s.b]))].filter(p => cityClearance(city, p.x, p.y) < -24)
      const doors = [0, 1, 2, 3].map(side => {
        const index = sideStart(outline, side) + (spans - 1) / 2 - cuts[side]
        const { x, y } = citySectionAt(outline, index)
        const point = (d: number) => ({ x: center.x + Math.sign(x - center.x) * d, y: center.y + Math.sign(y - center.y) * d })
        return { index, gate: { x, y }, porch: point(half + 22), yard: point(half - 26) }
      })
      const links: Street[] = []
      const gates: number[] = []
      const entrances = doors.flatMap((door, side) => forks.map(fork => ({ door, side, fork, length: distance(door.porch, fork) })))
        .sort((a, b) => a.length - b.length)
      for (const { door, side, fork, length } of entrances) {
        if (length > 360) break
        if (length < 8) continue
        const { porch, gate, yard, index } = door
        if (Math.hypot(porch.x, porch.y) > edge || crossesCityWall(ring, fork, porch, 8)
          || crossesCityWall(walls, fork, porch, 8) || crossesCityWall(walls, porch, gate, 8)) continue
        if (gates.length && (doors[(side + 2) % 4].index !== gates[0] || links[0].a === fork)) continue
        const lane = (a: Point, b: Point): Street => ({ a, b, radius: 8, kind: 'secondary', surface: 'gravel' })
        links.push(lane(fork, porch), lane(porch, gate), lane(gate, yard))
        gates.push(index)
        if (spans === 5 || gates.length === 2) break
      }
      if (!gates.length) continue
      const posts = ring.filter(p => !p.straight && !gates.includes(p.index) && p.index % 2 === 0).map(p => p.index)
      const outwork: Outwork = { ...outline, material, maxHp, gateMaxHp: Math.floor(.56 * maxHp), gates, posts }
      const side = doors.findIndex(d => d.index === gates[0])
      const a = doors[side].yard, b = doors[(side + 2) % 4].yard
      const yard: Street = { a, b, radius: 19, kind: 'main', surface: 'paving' }
      if (outworkLots(outwork, 0).some(p => !dry(p, p.radius + 8))) continue
      if (fortified && ![...links, yard].every(s => dryStreet(s, dry))) continue
      return { outwork, routes: [...retained, ...links], yard }
    }
  }
}
