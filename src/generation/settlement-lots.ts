import { cityClearance, cityGeometry, citySections, crossesCityWall } from '../city-wall.ts'
import { crossesWater, fortPoint, fortRadius, moatGeometry, type CityWall, type Fort } from '../fort.ts'
import type { random } from '../random.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import type { WorldSite } from './world-network.ts'

export type SettlementLot = Point & {
  radius: number
  street: number
  frontage: Point
  suburb: boolean
}

export function settlementLots(site: WorldSite, streets: Street[], edge: number, plaza: Point,
  city: CityWall | undefined, fort: Fort | undefined, roll: ReturnType<typeof random>, dry: (p: Point, margin: number) => boolean) {
  const scale = site.footprint.scale
  const lots: SettlementLot[] = []
  const sections = city && citySections(city)
  const keep = { x: 0, y: 0 }
  const moat = fort && moatGeometry(fort, keep)
  const large = { farm: 0, village: 0, town: 1, city: 2, citadel: 3 }[scale]
  const medium = { farm: 1, village: 2, town: 5, city: 8, citadel: 12 }[scale]
  const sides = streets.flatMap((s, street) => [-1, 1].map(sign => ({ s, street, sign, order: roll(65536) })))
    .sort((a, b) => a.order - b.order)
  function available(p: Point, size: number, front: Point) {
    if (p.x ** 2 + p.y ** 2 > (edge - size - 20) ** 2
      || p.x ** 2 + p.y ** 2 < (43 + size + 22) ** 2
      || (p.x - plaza.x) ** 2 + (p.y - plaza.y) ** 2 < (size + 32) ** 2) return false
    if (fort) {
      const axes = fortPoint(keep, p.x, p.y, cityGeometry)
      const bank = fort.moat ? cityGeometry.outerBank : cityGeometry.extent + cityGeometry.thickness / 2
      if (Math.max(Math.abs(axes.x), Math.abs(axes.y)) < bank + fortRadius(cityGeometry, size + 16)) return false
    }
    if (city) {
      const distance = cityClearance(city, p.x, p.y)
      const access = cityClearance(city, front.x, front.y)
      const inside = access > 0
      if (inside ? access < 8 : access > -16) return false
      if (inside ? distance < size + 16 : distance > -size - 24) return false
    }
    for (const other of lots) {
      if ((other.x - p.x) ** 2 + (other.y - p.y) ** 2 < (size + other.radius + 14) ** 2
        || distanceToSegmentSquared(other, p, front) < (other.radius + 8) ** 2
        || distanceToSegmentSquared(p, other, other.frontage) < (size + 8) ** 2) return false
    }
    if (!streets.every(({ a, b, radius }) => distanceToSegmentSquared(p, a, b) >= (size + radius + 3) ** 2)) return false
    if (sections && crossesCityWall(sections, p, front, 8)) return false
    if (distanceToSegmentSquared(keep, p, front) < (43 + 8) ** 2
      || (fort && crossesCityWall(fort.walls, p, front, 8))
      || (moat && crossesWater(moat, p.x, p.y, front.x, front.y, 8))) return false
    return dry(p, size + 8)
  }

  function place(p: Point, radius: number, street: number, frontage: Point) {
    if (available(p, radius, frontage)) {
      lots.push({ ...p, radius, street, frontage, suburb: !!city && cityClearance(city, p.x, p.y) < 0 })
    }
  }

  for (const [radius, limit] of [[43, large], [30, large + medium], [25, 255]]) {
    for (const extra of [0, 20, 42, 60]) {
      for (const { s, street, sign } of sides) {
        if (lots.length >= limit) break
        const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y
        const length = Math.hypot(dx, dy)
        const steps = Math.ceil(length / 9)
        for (let i = 0; i <= steps && lots.length < limit; i++) {
          const frontage = { x: s.a.x + dx * i / steps, y: s.a.y + dy * i / steps }
          const offset = sign * (radius + s.radius + 4 + extra + roll(5)) / length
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
  return lots
}
