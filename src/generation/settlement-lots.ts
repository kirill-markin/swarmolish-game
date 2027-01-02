import { barracksRow, cornerTowers, noteShorelines } from './city-batteries.ts'
import { reserveRegiments, type DrillPost } from './regiments.ts'
import { cityChannelClear } from './city-river.ts'
import { settlementMoat } from '../city-moat.ts'
import { sideStart, insideCity, isGrandMetropolis, wardClearance, cityClearance, cityGeometry, citySections, crossesCityWall } from '../city-wall.ts'
import { outworks, crossesWater, overlapsWater, fortPoint, fortRadius, type CityWall, type Fort } from '../fort.ts'
import type { BuildingId, OutpostSpec } from '../content/buildings.ts'
import type { random } from '../random.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import { segmentIndex } from './world-grid.ts'
import { cityCapacity, inDistrict } from './settlement-size.ts'
import type { WorldLayout } from './campaign-base.ts'
import type { WorldSite } from './world-network.ts'
import { outworkLots } from './outwork.ts'
import { squareKind, squarePoint, squareStalls } from './settlement-squares.ts'

const squareTrades = {
  sanctum: [],
  market: ['market', 'bakery', 'inn'],
  civic: ['chapel', 'inn'],
  parade: ['smithy', 'granary'],
} as const

export type SettlementLot = Point & {
  radius: number
  street: number
  frontage: Point
  suburb: boolean
  bend?: true
  farmLane?: boolean
  shoreline?: true
  drill?: DrillPost
  yard?: BuildingId
  trade?: (typeof squareTrades)[keyof typeof squareTrades][number]
  battery?: 'watchtower' | 'bombard' | 'barracks'
}

export function settlementLots(site: WorldSite, streets: Street[], edge: number, plaza: Point,
  city: CityWall | undefined, fort: Fort | undefined, roll: ReturnType<typeof random>, dry: (p: Point, margin: number) => boolean,
  keep: Point, layout: WorldLayout) {
  const scale = site.footprint.scale
  const rows = !!city && scale !== 'village'
  const forts = outworks(city)
  const lots = forts.flatMap((fort, i) => outworkLots(fort, streets.length - forts.length + i))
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
  const lanesAt = suburbs && site.wards ? segmentIndex(suburbs, 150, 150) : undefined
  const furniture = streets.flatMap(s => squareKind(s) === 'market' ? squareStalls(s)
    : squareKind(s) === 'civic' ? [squarePoint(s, .5, s.radius + 20)] : [])
  const moat = fort && settlementMoat(fort, keep, city)
  // Leave planting strips on the longer interior approaches before filling house rows.
  const length = (s: Street) => Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y)
  const avenues = city?.ward && !(city.bastion && layout >= 11) ? streets.filter(s => s.kind !== 'lane' && !squareKind(s) && length(s) >= 135
    && insideCity(city, (s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2, 45))
    .sort((a, b) => length(b) - length(a)).slice(0, city.bastion ? 3 : 1) : []
  const large = { farm: 0, village: 0, town: 1, city: 2, citadel: 3, metropolis: 8 }[scale]
  const medium = { farm: 1, village: 2, town: 5, city: 8, citadel: 12, metropolis: 32 }[scale]
  const sides = streets.flatMap((s, street) => [-1, 1].map(sign => ({ s, street, sign, order: roll(65536) })))
    .sort((a, b) => (rows && Number(b.s.kind === 'lane') - Number(a.s.kind === 'lane')) || a.order - b.order)

  const maxRadius = 43, bucket = 104, frontageReach = 128
  const indexedDistrict = scale === 'metropolis' || scale === 'citadel' || !!site.wards
  const streetIndex = indexedDistrict ? segmentIndex(streets, maxRadius + 3, bucket) : undefined
  // Pad each frontage by the projected half-wall (24) and swept aisle (2 × 8).
  const wallIndex = indexedDistrict && sections
    ? segmentIndex(sections.map(a => ({ a, b: a, radius: 24 })), frontageReach + 16, bucket) : undefined
  // Placement only appends. Once lots can move at bends, check the finished list directly.
  type Parcel = { a: SettlementLot, b: Point, radius: number }
  const lotIndex = indexedDistrict ? segmentIndex<Parcel>([], maxRadius + 90, bucket) : undefined
  let indexed = 0
  function clearFrontage(p: Point, size: number, front: Point, moving?: SettlementLot) {
    if (lotIndex) {
      while (indexed < lots.length) {
        const a = lots[indexed++]
        lotIndex.add({ a, b: a, radius: a.radius })
      }
    }
    const nearby = moving ? undefined : lotIndex?.(p.x, p.y)
    const count = nearby ? nearby.length : lots.length
    for (let i = 0; i < count; i++) {
      const other = nearby ? nearby[i].a : lots[i]
      if (other === moving) continue
      if (other.drill && distanceToSegmentSquared(p, other.drill.door, other.drill.home) < (size + other.drill.size + 8) ** 2) return false
      const d = (other.x - p.x) ** 2 + (other.y - p.y) ** 2
      // Even at maximum setback a frontage extends at most 81 past
      // its lot radius. Skip both segment tests beyond that plus the aisle.
      if (d > (size + other.radius + 90) ** 2) continue
      if (d < (size + other.radius + 14) ** 2
        || distanceToSegmentSquared(other, p, front) < (other.radius + 8) ** 2
        || distanceToSegmentSquared(p, other, other.frontage) < (size + 8) ** 2) return false
    }
    const roads = streetIndex ? streetIndex(p.x, p.y) : streets
    return roads.every(({ a, b, radius }) => distanceToSegmentSquared(p, a, b) >= (size + radius + 3) ** 2)
  }

  function available(p: Point, size: number, front: Point, moving?: SettlementLot) {
    if (lotIndex && !clearFrontage(p, size, front, moving)) return false
    if (forts.some(fort => cityClearance(fort, p.x, p.y) > -size - 24)) return false
    if (avenues.some(s => distanceToSegmentSquared(p, s.a, s.b) < (size + s.radius + 40) ** 2)) return false
    if (furniture.some(q => distanceToSegmentSquared(q, p, front) < (size + 26) ** 2)) return false
    if (p.x ** 2 + p.y ** 2 > (edge - size - 20) ** 2
      || (p.x - keep.x) ** 2 + (p.y - keep.y) ** 2 < (43 + size + 22) ** 2
      || (p.x - plaza.x) ** 2 + (p.y - plaza.y) ** 2 < (size + 32) ** 2) return false
    if (!inDistrict(site, p, size)) return false
    if (site.channel && !cityChannelClear(site, p, front, size + 8)) return false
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
      if (inside && gates?.some(gate => (gate.x - p.x) ** 2 + (gate.y - p.y) ** 2 < (size + 40) ** 2)) return false
    }
    if (!lotIndex && !clearFrontage(p, size, front, moving)) return false
    const walls = wallIndex && Math.abs(p.x - front.x) <= frontageReach && Math.abs(p.y - front.y) <= frontageReach
      ? wallIndex(p.x, p.y).map(segment => segment.a) : sections
    if (walls && (crossesCityWall(walls, p, front, 8) || (city?.bastion && crossesCityWall(walls, p, p, size + 2)))) return false
    if (distanceToSegmentSquared(keep, p, front) < (43 + 8) ** 2
      || (fort && crossesCityWall(fort.walls, p, front, 8))
      || (moat && crossesWater(moat, p.x, p.y, front.x, front.y, 8))) return false
    return dry(p, size + 8)
  }

  if (layout >= 11 && city && sections && !city.cliff && (city.bastion || scale === 'city' || scale === 'citadel')) {
    cornerTowers(city, sections, streets, lots, available)
    if (site.regiments && site.giant) reserveRegiments(site, streets, lots, available, sections, moat)
    if (city.bastion) barracksRow(streets, lots, available)
  }

  // Reserve a detached checkpoint across a through road before filling the suburbs.
  const checkpoints = forts.map(fort => fort.center)
  if (city?.winding) {
    for (const [street, s] of streets.entries()) {
      if (checkpoints.length >= 2) break
      if (s.kind === 'lane' || cityClearance(city, s.a.x, s.a.y) >= 0 || cityClearance(city, s.b.x, s.b.y) > -260) continue
      const reach = length(s)
      for (let d = reach - 136; d >= 172; d -= 32) {
        const center = squarePoint(s, d / reach, 0)
        if (checkpoints.some(p => Math.hypot(p.x - center.x, p.y - center.y) < 480)) continue
        function plot(along: number, offset: number) {
          const t = (d + along) / reach
          return { ...squarePoint(s, t, offset), street, frontage: squarePoint(s, t, 0), radius: 22, suburb: true }
        }
        const group: SettlementLot[] = [
          { ...plot(0, 52), battery: 'watchtower' }, { ...plot(-26, -48), battery: 'bombard' },
          { ...plot(-96, -48), trade: 'smithy' },
        ]
        if (!group.every(p => cityClearance(city, p.x, p.y) < -100 && available(p, p.radius, p.frontage))) continue
        lots.push(...group)
        checkpoints.push(center)
        break
      }
    }
  }
  function place(p: Point, radius: number, street: number, frontage: Point) {
    if (city && suburbs && !(site.landmark && Math.hypot(site.x + frontage.x - site.landmark.x, site.y + frontage.y - site.landmark.y) < site.landmark.radius + 130)
      && cityClearance(city, frontage.x, frontage.y) < 0
      && !(lanesAt ? lanesAt(frontage.x, frontage.y) : suburbs).some(({ a, b }) => distanceToSegmentSquared(frontage, a, b) < 150 ** 2)) return
    if (checkpoints.some(q => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < 156 ** 2)) return
    if (available(p, radius, frontage)) {
      lots.push({ ...p, radius, street, frontage, ...(farmLanes.has(street) && { farmLane: true }), suburb: !!city && cityClearance(city, p.x, p.y) < 0 })
    }
  }

  for (const [street, s] of streets.entries()) {
    const square = squareKind(s)
    if (!square || square === 'parade') continue
    const shops = squareTrades[square]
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
  const capacity = city && isGrandMetropolis(city) ? cityCapacity(site) - 1 : 255
  const compact = city && scale === 'citadel' && Math.min(city.columns, city.rows) < 21
  for (const [radius, limit] of [[43, lots.length + large], [30, shops + large + medium], [compact ? 22 : 25, capacity]]) {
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
      for (let i = 0; i < 12 && lots.length < capacity; i++) {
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
  // When a square is hemmed in by gates or trees, extend its trades down the adjoining lanes.
  if (city?.winding && sections) {
    for (const [street, s] of streets.entries()) {
      const kind = squareKind(s)
      if (!kind) continue
      const distance = (p: Point) => distanceToSegmentSquared(p, s.a, s.b)
      const nearby = lots.filter(p => !p.suburb && !p.battery && !p.drill && !p.trade && p.radius <= 25 && distance(p) < (s.radius + 100) ** 2)
        .sort((a, b) => distance(a) - distance(b))
      const center = squarePoint(s, .5, 0)
      for (const trade of squareTrades[kind]) {
        if (lots.some(lot => lot.street === street && lot.trade === trade)) continue
        const lot = nearby.find(p => !p.trade && !crossesCityWall(sections, p, center, 4))
        if (lot) lot.trade = trade
      }
    }
  }
  const ring = city && sections && layout >= 8 ? sections.slice(0, sideStart(city, 4)) : []
  const bends = ring.filter((p, i) => {
    const previous = ring.at(i - 1)!
    return p.side !== previous.side || p.straight !== previous.straight
  })
  // Look back from wall turns to the nearest street and shift a nearby parcel only when its new frontage is clear.
  if (city && !city.bastion && !city.outwork && scale !== 'village') {
    for (const turn of bends) {
      let best = 220 ** 2, street = -1
      for (const [i, s] of streets.entries()) {
        if (squareKind(s)) continue
        const d = distanceToSegmentSquared(turn, s.a, s.b)
        if (d >= best || !insideCity(city, s.a.x, s.a.y, 8) || !insideCity(city, s.b.x, s.b.y, 8)) continue
        street = i
        best = d
      }
      if (street < 0 || best < 92 ** 2) continue
      const { a, b } = streets[street]
      const dx = b.x - a.x, dy = b.y - a.y
      const t = Math.max(0, Math.min(1, ((turn.x - a.x) * dx + (turn.y - a.y) * dy) / (dx * dx + dy * dy)))
      const frontage = { x: a.x + dx * t, y: a.y + dy * t }
      let parcel: SettlementLot | undefined
      let nearest = 165 ** 2
      for (const lot of lots) {
        if (lot.suburb || lot.farmLane || lot.bend || lot.trade || lot.battery || lot.radius !== 25) continue
        const d = (turn.x - lot.x) ** 2 + (turn.y - lot.y) ** 2
        if (d < nearest) {
          nearest = d
          parcel = lot
        }
      }
      if (!parcel) continue
      const distance = Math.sqrt(best)
      for (const depth of [105, 85, 65, 45]) {
        if (depth >= distance) continue
        const fraction = depth / distance
        const p = { x: frontage.x + (turn.x - frontage.x) * fraction, y: frontage.y + (turn.y - frontage.y) * fraction }
        if (distance - depth > Math.sqrt(nearest) - 12) break
        if (!available(p, 25, frontage, parcel)) continue
        Object.assign(parcel, p, { street, frontage, bend: true })
        break
      }
    }
  }

  if (layout >= 11 && (scale === 'town' || scale === 'city')) noteShorelines(lots, edge, dry)

  const farm = lots.filter(p => p.farmLane && p.radius === 25)
    .sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y))[0]
  if (farm) {
    const index = lots.indexOf(farm)
    lots.splice(index, 1)
    lots.unshift(farm)
  }
  if (!city) return { lots, bends }
  // Keep the first roadside hamlet together even on smaller building budgets.
  const bend = suburbs && suburbs[0]?.b
  const roadside = (p: SettlementLot) => !!bend && p.suburb && (p.x - bend.x) ** 2 + (p.y - bend.y) ** 2 < 156 ** 2
  lots.sort((a, b) => Number(b === farm) - Number(a === farm) || Number(!!b.battery) - Number(!!a.battery)
    || Number(!!b.trade) - Number(!!a.trade)
    || Math.max(25, b.radius) - Math.max(25, a.radius) || Number(roadside(b)) - Number(roadside(a))
    || Number(a.suburb) - Number(b.suburb)
    || (a.suburb && a.radius === 25 ? a.street - b.street : 0))
  return { lots, bends }
}

// Exchange an ordinary parcel for a roomier surveyed lot without changing the building budget.
export function reserveYards(occupied: readonly SettlementLot[], lots: readonly SettlementLot[], keep: Point, choices: readonly OutpostSpec[]) {
  const selected = [...occupied]
  const spare = new Set(lots.slice(occupied.length))
  for (const { yard, contentId, radius } of choices) {
    if (!yard) continue
    const ordinary = (lot: SettlementLot) => !lot.trade && !lot.battery && !lot.drill && !lot.yard && lot.radius >= radius
    const slot = selected.findLastIndex(p => ordinary(p) && p.radius <= Math.max(radius, 25))
    const near = segmentIndex(selected.map(a => ({ a, b: a, radius: 0 })), yard.spacing, yard.spacing)
    let best: SettlementLot | undefined, score = -Infinity
    for (const lot of [...selected, ...spare]) {
      const vacant = spare.has(lot)
      if (!ordinary(lot) || (vacant && slot < 0)) continue
      const d = (p: Point) => (lot.x - p.x) ** 2 + (lot.y - p.y) ** 2
      let room = Math.min(d(keep), yard.spacing ** 2)
      for (const { a } of near(lot.x, lot.y)) {
        if (a !== lot && (!vacant || a !== selected[slot])) room = Math.min(room, d(a))
      }
      const rank = Math.sqrt(room) + (lot.suburb ? 44 : 0) + (lot.farmLane ? 12 : 0) + Math.min(20, Math.sqrt(d(lot.frontage)) / 4)
      if (rank > score) {
        best = lot
        score = rank
      }
    }
    if (best) {
      const index = spare.delete(best) ? slot : selected.indexOf(best)
      selected[index] = { ...best, yard: contentId }
    }
  }
  return selected
}
