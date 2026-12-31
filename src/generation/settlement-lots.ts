import { settlementMoat } from '../city-moat.ts'
import { insideCity, wardClearance, cityClearance, cityGeometry, citySections, crossesCityWall } from '../city-wall.ts'
import { crossesWater, overlapsWater, fortPoint, fortRadius, type CityWall, type Fort } from '../fort.ts'
import type { random } from '../random.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import type { WorldSite } from './world-network.ts'
import { squareKind, squarePoint, squareStalls } from './settlement-squares.ts'

export type SettlementLot = Point & {
  radius: number
  street: number
  frontage: Point
  suburb: boolean
  farmLane?: boolean
  trade?: 'market' | 'bakery' | 'inn' | 'chapel'
}

export function settlementLots(site: WorldSite, streets: Street[], edge: number, plaza: Point,
  city: CityWall | undefined, fort: Fort | undefined, roll: ReturnType<typeof random>, dry: (p: Point, margin: number) => boolean,
  keep: Point) {
  const scale = site.footprint.scale
  const rows = !!city && scale !== 'village'
  const lots: SettlementLot[] = []
  const farmLanes = new Set<number>()
  if (site.seed % 2 && scale !== 'farm') {
    // Prefer a quiet dead end over the through road for the mill yard.
    const ends = new Set(streets.map(s => s.a))
    for (const [i, s] of streets.entries()) {
      if (s.kind === 'lane' && !ends.has(s.b) && Math.hypot(s.b.x, s.b.y) > edge * .55
        && (!city || cityClearance(city, s.b.x, s.b.y) < -40)) farmLanes.add(i)
    }
  }
  const sections = city && citySections(city)
  const gates = sections?.filter(section => section.gate)
  const suburbs = city?.bastion && streets.filter(s => s.kind === 'lane' && cityClearance(city, s.b.x, s.b.y) < 0)
  const furniture = streets.flatMap(s => squareKind(s) === 'market' ? squareStalls(s)
    : squareKind(s) === 'civic' ? [squarePoint(s, .5, s.radius + 20)] : [])
  const moat = fort && settlementMoat(fort, keep, city)
  const large = { farm: 0, village: 0, town: 1, city: 2, citadel: 3, metropolis: 8 }[scale]
  const medium = { farm: 1, village: 2, town: 5, city: 8, citadel: 12, metropolis: 32 }[scale]
  const sides = streets.flatMap((s, street) => [-1, 1].map(sign => ({ s, street, sign, order: roll(65536) })))
    .sort((a, b) => (rows && Number(b.s.kind === 'lane') - Number(a.s.kind === 'lane')) || a.order - b.order)

  function available(p: Point, size: number, front: Point) {
    if (furniture.some(q => distanceToSegmentSquared(q, p, front) < (size + 26) ** 2)) return false
    if (p.x ** 2 + p.y ** 2 > (edge - size - 20) ** 2
      || (p.x - keep.x) ** 2 + (p.y - keep.y) ** 2 < (43 + size + 22) ** 2
      || (p.x - plaza.x) ** 2 + (p.y - plaza.y) ** 2 < (size + 32) ** 2) return false
    if (site.bank) {
      // Front doors must open onto their own bank, never midway along the bridge.
      const { normal, offset } = site.bank
      const side = front.x * normal.x + front.y * normal.y - offset
      if (Math.abs(side) < 40 || side * (p.x * normal.x + p.y * normal.y - offset) <= 0) return false
    }
    if (fort) {
      if (moat?.belt && overlapsWater(moat, p.x, p.y, size + 8)) return false
      const axes = fortPoint(keep, p.x, p.y, cityGeometry)
      const bank = moat ? moat.geometry.outerBank : cityGeometry.extent + cityGeometry.thickness / 2
      if (Math.max(Math.abs(axes.x - keep.x), Math.abs(axes.y - keep.y)) < bank + fortRadius(cityGeometry, size + 16)) return false
    }
    if (city) {
      if (wardClearance(city, p.x, p.y) < size + 8) return false
      const distance = cityClearance(city, p.x, p.y)
      const access = cityClearance(city, front.x, front.y)
      const inside = access > 0
      if (inside ? access < 8 : access > -16) return false
      if (inside ? distance < size + 16 : distance > -size - 24) return false
      if (!inside && suburbs && !suburbs.some(({ a, b }) => distanceToSegmentSquared(front, a, b) < 150 ** 2)) return false
      if (inside && gates?.some(gate => (gate.x - p.x) ** 2 + (gate.y - p.y) ** 2 < (size + 40) ** 2)) return false
    }
    for (const other of lots) {
      const d = (other.x - p.x) ** 2 + (other.y - p.y) ** 2
      // Even at maximum setback a frontage extends at most 81 past
      // its lot radius. Skip both segment tests beyond that plus the aisle.
      if (d > (size + other.radius + 90) ** 2) continue
      if (d < (size + other.radius + 14) ** 2
        || distanceToSegmentSquared(other, p, front) < (other.radius + 8) ** 2
        || distanceToSegmentSquared(p, other, other.frontage) < (size + 8) ** 2) return false
    }
    if (!streets.every(({ a, b, radius }) => distanceToSegmentSquared(p, a, b) >= (size + radius + 3) ** 2)) return false
    if (sections && (crossesCityWall(sections, p, front, 8) || (city?.bastion && crossesCityWall(sections, p, p, size + 2)))) return false
    if (distanceToSegmentSquared(keep, p, front) < (43 + 8) ** 2
      || (fort && crossesCityWall(fort.walls, p, front, 8))
      || (moat && crossesWater(moat, p.x, p.y, front.x, front.y, 8))) return false
    return dry(p, size + 8)
  }

  function place(p: Point, radius: number, street: number, frontage: Point) {
    if (available(p, radius, frontage)) {
      lots.push({ ...p, radius, street, frontage, ...(farmLanes.has(street) && { farmLane: true }), suburb: !!city && cityClearance(city, p.x, p.y) < 0 })
    }
  }

  for (const [street, s] of streets.entries()) {
    const square = squareKind(s)
    if (!square || square === 'parade') continue
    const shops = square === 'market' ? ['market', 'bakery', 'inn'] as const : ['chapel', 'inn'] as const
    let placed = 0
    for (const t of [.5, .14, .86]) {
      if (placed === shops.length) break
      const frontage = squarePoint(s, t, 0)
      const p = squarePoint(s, t, -s.radius - 25.5)
      if (available(p, 22, frontage)) lots.push({ ...p, street, frontage, radius: 22, suburb: false, trade: shops[placed++] })
    }
  }
  const shops = lots.length
  for (const square of streets) {
    if (squareKind(square) !== 'parade') continue
    for (const [street, s] of streets.entries()) {
      if (s.kind !== 'lane' || s.a !== square.a && s.a !== square.b) continue
      const frontage = squarePoint(s, .5, 0)
      for (const sign of [-1, 1]) place(squarePoint(s, .5, sign * 44), 30, street, frontage)
    }
  }
  const compact = city && scale === 'citadel' && Math.min(city.columns, city.rows) < 21
  for (const [radius, limit] of [[43, lots.length + large], [30, shops + large + medium], [compact ? 22 : 25, 255]]) {
    for (const extra of city?.ward ? [0, 9, 20, 42, 60] : [0, 20, 42, 60]) {
      for (const { s, street, sign } of sides) {
        if (lots.length >= limit) break
        const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y
        const length = Math.hypot(dx, dy)
        // Eight intervals fit two adjacent houses with their 14-unit gap.
        const steps = rows ? length / (radius === 22 ? 7.3 : 8.1) : Math.ceil(length / 9)
        for (let i = 0; i <= steps && lots.length < limit; i++) {
          const frontage = { x: s.a.x + dx * i / steps, y: s.a.y + dy * i / steps }
          const offset = sign * (radius + s.radius + 4 + extra + (rows ? 0 : roll(5))) / length
          const p = { x: frontage.x - dy * offset, y: frontage.y + dx * offset }
          place(p, radius, street, frontage)
        }
      }
    }
  }
  // Corners and the ends of short lanes have frontage beyond both straight rows.
  for (const setback of [30, 50, 70]) {
    for (const [street, { b: frontage, radius }] of streets.entries()) {
      for (let i = 0; i < 12 && lots.length < 255; i++) {
        const angle = i * Math.PI / 6
        const depth = setback + radius
        place({ x: frontage.x + depth * Math.cos(angle), y: frontage.y + depth * Math.sin(angle) }, 25, street, frontage)
      }
    }
  }
  // Infill the narrow strips between successive walls with small civilian plots.
  if (city?.ward || compact) {
    for (const { s, street, sign } of sides) {
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y
      const length = Math.hypot(dx, dy)
      for (let d = 0; d < length; d += 6) {
        const frontage = { x: s.a.x + dx * d / length, y: s.a.y + dy * d / length }
        if (!insideCity(city, frontage.x, frontage.y, 8)) continue
        for (const extra of [0, 8, 24]) {
          const offset = sign * (26 + s.radius + extra) / length
          place({ x: frontage.x - dy * offset, y: frontage.y + dx * offset }, 22, street, frontage)
        }
      }
    }
  }
  const farm = lots.filter(p => p.farmLane && p.radius === 25)
    .sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y))[0]
  if (farm) {
    const index = lots.indexOf(farm)
    lots.splice(index, 1)
    lots.unshift(farm)
  }
  if (!city) return lots
  // Keep the first roadside hamlet together even on smaller building budgets.
  const bend = suburbs && suburbs[0]?.b
  const roadside = (p: SettlementLot) => !!bend && p.suburb && (p.x - bend.x) ** 2 + (p.y - bend.y) ** 2 < 156 ** 2
  return lots.sort((a, b) => Number(b === farm) - Number(a === farm) || Number(!!b.trade) - Number(!!a.trade)
    || Math.max(25, b.radius) - Math.max(25, a.radius) || Number(roadside(b)) - Number(roadside(a))
    || Number(a.suburb) - Number(b.suburb)
    || (a.suburb && a.radius === 25 ? a.street - b.street : 0))
}
