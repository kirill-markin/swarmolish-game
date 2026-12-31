import { belt, beltExtent, beltGates, cityGeometry, citySectionAt } from './city-wall.ts'
import { fortPoint, moatGeometry, worldPoint, type CityWall, type Fort, type Moat } from './fort.ts'
import type { Point } from './world.ts'

export const beltBank = 48

// The two banks follow the same eight wall faces. Split the water at the
// decks once, so movement tests never have to subtract a bridge from a path.
function moatBelt(city: CityWall, keep: Point) {
  const ring = belt(city)
  const { center, cuts } = ring
  const { span } = cityGeometry
  const inner: Point[] = [], outer: Point[] = [], bridges: Point[][] = []
  const water: ReturnType<typeof strip>[] = []
  for (const [side, index] of beltGates(city).entries()) {
    const gate = citySectionAt(ring, index)
    const p = fortPoint(center, gate.x, gate.y, cityGeometry)
    const sign = side < 2 ? 1 : -1
    const along = sign * (side % 2 ? p.y - center.y : p.x - center.x)
    function bank(offset: number) {
      const across = beltExtent + offset
      // Intersect the parallel offsets of the diagonal wall and its bevel.
      const end = across - (2 - Math.SQRT2) * offset
      const at = (u: number) => worldPoint(center, center.x + sign * (side % 2 ? across : u),
        center.y + sign * (side % 2 ? u : -across), cityGeometry)
      return [at(-end + cuts![side] * span), at(along - span / 2), at(along + span / 2),
        at(end - cuts![(side + 1) % 4] * span)]
    }
    const a = bank(22), b = bank(beltBank)
    inner.push(a[0], a[3])
    outer.push(b[0], b[3])
    bridges.push([a[1], a[2], b[2], b[1]])
    for (const i of [0, 2]) water.push(strip(a[i], b[i], b[i + 1], a[i + 1]))
  }
  for (let i = 1; i < inner.length; i += 2) {
    const next = (i + 1) % inner.length
    water.push(strip(inner[i], outer[i], outer[next], inner[next]))
  }
  const reach = Math.max(...outer.map(p => Math.max(Math.abs(p.x - keep.x), Math.abs(p.y - keep.y))))
  return { inner, outer, bridges, water, reach }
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
