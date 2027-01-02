import { belt, cityClearance, citySections, crossesCityWall } from '../city-wall.ts'
import { crossesWater, type CityWall, type Moat } from '../fort.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import { districtSquare, squareKind, squarePoint } from './settlement-squares.ts'

export type Avenue = { a: Point, b: Point, crossings: Point[], court?: Street }
type Interval = { start: number, end: number }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// Keep the gate districts' own grounds, then widen straight runs between junctions.
// Pick all the grounds before branching off the side streets so the ranks stay clear.
export function regimentAvenues(city: CityWall, paths: Avenue[], streets: Street[], target: number, moat: Moat) {
  const squares = streets.filter(s => squareKind(s))
  const sections = citySections(city)
  const plans = paths.map(path => ({ path, yards: [] as Interval[] }))
  const gaps = plans.flatMap(({ path, yards }) => {
    const length = distance(path.a, path.b)
    const stops = [0, ...path.crossings.map(p => distance(path.a, p)).sort((a, b) => a - b), length]
    return stops.slice(1).map((end, i) => ({ path, yards, length, from: stops[i], span: end - stops[i] }))
  }).sort((a, b) => b.span - a.span)
  let count = squares.filter(s => squareKind(s) === 'parade').length
  // Use shorter ranks on tight sites where the moat cuts off a long block.
  for (const limit of [210, 128]) for (const { path, yards, length, from, span } of gaps) {
    if (count === target) break
    const width = Math.min(limit, span - 112)
    if (width < 120) break
    const road = districtSquare(path.a, path.b, 20)
    for (const fraction of [.5, 0, 1]) {
      const start = from + 56 + (span - width - 112) * fraction
      const end = start + width
      const a = squarePoint(road, start / length, 0), b = squarePoint(road, end / length, 0)
      if (squares.some(s => Math.min(distanceToSegmentSquared(a, s.a, s.b), distanceToSegmentSquared(b, s.a, s.b),
        distanceToSegmentSquared(s.a, a, b), distanceToSegmentSquared(s.b, a, b)) < (s.radius + 54) ** 2)) continue
      if (crossesWater(moat, a.x, a.y, b.x, b.y, 56) || crossesCityWall(sections, a, b, 56)) continue
      yards.push({ start, end })
      squares.push(districtSquare(a, b, 54))
      count++
      break
    }
  }
  return plans.flatMap(({ path, yards }) => mainAvenue(city, path, yards, moat))
}

// Parallel streets stop at the middle moat or the flank of a ceremonial square.
// Leave a double row of houses between streets, with cross streets at block ends.
export function mainAvenue(city: CityWall, { a, b, crossings, court }: Avenue, drill: number | Interval[], moat: Moat | undefined) {
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  const point = (d: number, inset: number) => ({
    x: a.x + (dx * d - dy * inset) / length,
    y: a.y + (dy * d + dx * inset) / length,
  })
  const stops = new Map<number, Point>([[0, a], [length, b]])
  const turns = crossings.map(p => Math.hypot(p.x - a.x, p.y - a.y))
  crossings.forEach((p, i) => stops.set(turns[i], p))
  const streets: Street[] = []
  const lane = (a: Point, b: Point) => streets.push({ a, b, radius: 6, kind: 'lane', surface: 'trail' })

  // Keep the drill ranks off the route between the gates.
  const parades = typeof drill === 'number' ? [] : drill
  if (typeof drill === 'number' && drill && moat) {
    const gaps = [[0, Math.min(...turns)], [Math.max(...turns), length]]
    for (const [from, to] of gaps.sort(([a, b], [c, d]) => (d - c) - (b - a))) {
      const width = Math.min(drill, to - from - 150)
      if (width < 132) break
      const start = (from + to - width) / 2
      const p = point(start, 0), q = point(start + width, 0)
      if (crossesWater(moat, p.x, p.y, q.x, q.y, 56)) continue
      parades.push({ start, end: start + width })
      break
    }
  }
  for (const { start, end } of parades) {
    stops.set(start, point(start, 0))
    stops.set(end, point(end, 0))
  }
  const bank = belt(city)
  function block(start: number, end: number, inset: number) {
    const blocks = Math.ceil((end - start) / 448)
    const previous = inset === 152 ? 0 : inset - 144
    let linked = false
    for (let i = 0; i <= blocks; i++) {
      const d = start + (end - start) * i / blocks
      // Preserve a clear center aisle through the parade and both gate approaches.
      if (turns.some(t => Math.abs(d - t) < 70) || parades.some(p => d > p.start - 30 && d < p.end + 30)) continue
      lane(point(d, previous), point(d, inset))
      linked = true
    }
    if (linked || turns[1] >= start && turns[1] <= end) lane(point(start, inset), point(end, inset))
  }
  for (let inset = 152; inset < length / 2; inset += 144) {
    const count = streets.length
    let start = -1
    for (let d = inset; d <= length - inset + 24; d += 24) {
      const p = point(d, inset)
      if (d <= length - inset && cityClearance(bank, p.x, p.y) < -76
        && (!court || distanceToSegmentSquared(p, court.a, court.b) > (court.radius + 32) ** 2)) {
        if (start < 0) start = d
        continue
      }
      if (start >= 0 && d - 24 - start >= 168) block(start, d - 24, inset)
      start = -1
    }
    if (streets.length === count) break
  }
  const ordered = [...stops].sort(([x], [y]) => x - y)
  for (let i = 1; i < ordered.length; i++) {
    const [d, start] = ordered[i - 1]
    streets.push(districtSquare(start, ordered[i][1], parades.some(p => d === p.start) ? 54 : 20))
  }
  return streets
}
