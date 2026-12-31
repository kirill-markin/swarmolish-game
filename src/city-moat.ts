import { belt, beltExtent, beltGates, cityGeometry, citySectionAt, cityWing } from './city-wall.ts'
import { fortPoint, moatGeometry, worldPoint, type CityWall, type Fort, type Moat } from './fort.ts'
import type { Point } from './world.ts'

export const beltBank = 48

function moatBelt(city: CityWall, keep: Point) {
  const ring = belt(city)
  const { center, cuts } = ring
  const { span } = cityGeometry
  const inner: Point[] = [], outer: Point[] = [], bridges: Point[][] = []
  const crossings: number[] = []
  const wingEnds = new Set<number>()
  for (const [side, index] of beltGates(city).entries()) {
    const wing = cityWing(ring, side)
    const gate = citySectionAt(ring, index)
    const p = fortPoint(center, gate.x, gate.y, cityGeometry)
    const sign = side < 2 ? 1 : -1
    const along = sign * (side % 2 ? p.y - center.y : p.x - center.x)
    function bank(offset: number) {
      const across = beltExtent + offset
      // Intersect the parallel offsets of the diagonal wall and its bevel.
      const end = across - (2 - Math.SQRT2) * offset
      const at = (u: number, v: number) => worldPoint(center, center.x + sign * (side % 2 ? v : u),
        center.y + sign * (side % 2 ? u : -v), cityGeometry)
      const corners = [at(-end + cuts![side] * span, across)]
      const front = across + (wing?.depth ?? 0) * span
      if (wing) {
        const left = wing.from * span - offset, right = wing.to * span + offset
        corners.push(at(left, across), at(left, front), at(right, front), at(right, across))
      }
      corners.push(at(end - cuts![(side + 1) % 4] * span, across))
      return { corners, start: at(along - span / 2, front), end: at(along + span / 2, front) }
    }
    const a = bank(22), b = bank(beltBank)
    if (wing) {
      wingEnds.add(inner.length + 1)
      wingEnds.add(inner.length + 3)
    }
    crossings.push(inner.length + (wing ? 2 : 0))
    inner.push(...a.corners)
    outer.push(...b.corners)
    bridges.push([a.start, a.end, b.end, b.start])
  }
  // Paint continuous strips under the decks, but leave dry spans for movement.
  const banks = inner.map((p, i) => {
    const next = (i + 1) % inner.length
    return strip(p, outer[i], outer[next], inner[next])
  })
  const water = banks.flatMap((bank, i) => {
    const deck = bridges[crossings.indexOf(i)]
    if (!deck) {
      // At a projecting corner the diagonal seam meets the bank at 45 degrees.
      // Limit swept bodies to the end of the strip so widening that angle for
      // a plaza or building cannot extend the water beyond the corner.
      if (wingEnds.has(i)) {
        const { x, y } = bank.edges[1]
        const points = [inner[i], outer[i], inner[i + 1], outer[i + 1]]
        const ends = points.map(p => p.x * y - p.y * x)
        return [{ ...bank, edges: [...bank.edges, { x: y, y: -x, limit: Math.max(...ends) },
          { x: -y, y: x, limit: -Math.min(...ends) }] }]
      }
      return [bank]
    }
    const next = (i + 1) % inner.length
    return [strip(inner[i], outer[i], deck[3], deck[0]), strip(deck[1], deck[2], outer[next], inner[next])]
  })
  const reach = Math.max(...outer.map(p => Math.max(Math.abs(p.x - keep.x), Math.abs(p.y - keep.y))))
  return { inner, outer, bridges, banks, water, reach }
}

export type MoatBelt = ReturnType<typeof moatBelt>

function strip(...points: Point[]) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const edges = points.map((p, i) => {
    const q = points[(i + 1) % points.length]
    const length = Math.hypot(q.x - p.x, q.y - p.y)
    const x = (q.y - p.y) / length, y = (p.x - q.x) / length
    return { x, y, limit: p.x * x + p.y * y }
  })
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys), edges }
}

const belts = new WeakMap<CityWall, MoatBelt>()

export function settlementMoat(fort: Fort, center: Point, city: CityWall | undefined): Moat | undefined {
  const moat = moatGeometry(fort, center)
  if (fort.moat !== 'tiered') return moat
  if (!moat || !city?.bastion || !city.ward) throw new RangeError('Tiered moat requires a middle wall')
  let channel = belts.get(city)
  if (!channel) {
    channel = moatBelt(city, center)
    belts.set(city, channel)
  }
  return { ...moat, belt: channel }
}
