import { belt, cityClearance } from '../city-wall.ts'
import { crossesWater, type CityWall, type Moat } from '../fort.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import { districtSquare } from './settlement-squares.ts'

// Parallel streets stop at the middle moat or the flank of a ceremonial square.
// Leave a double row of houses between streets, with cross streets at block ends.
export function mainAvenue(city: CityWall, a: Point, b: Point, crossings: Point[], court: Street | undefined,
  drill: number, moat: Moat | undefined) {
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
  let parade = -1, paradeEnd = -1
  if (drill && moat) {
    const gaps = [[0, Math.min(...turns)], [Math.max(...turns), length]]
    for (const [from, to] of gaps.sort(([a, b], [c, d]) => (d - c) - (b - a))) {
      const width = Math.min(drill, to - from - 150)
      if (width < 132) break
      const start = (from + to - width) / 2
      const p = point(start, 0), q = point(start + width, 0)
      if (crossesWater(moat, p.x, p.y, q.x, q.y, 56)) continue
      parade = start
      paradeEnd = start + width
      stops.set(start, p)
      stops.set(paradeEnd, q)
      break
    }
  }
  const bank = belt(city)
  function block(start: number, end: number, inset: number) {
    const blocks = Math.ceil((end - start) / 448)
    const previous = inset === 152 ? 0 : inset - 144
    let linked = false
    for (let i = 0; i <= blocks; i++) {
      const d = start + (end - start) * i / blocks
      // Preserve a clear center aisle through the parade and both gate approaches.
      if (turns.some(t => Math.abs(d - t) < 70) || parade >= 0 && d > parade - 30 && d < paradeEnd + 30) continue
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
    streets.push(districtSquare(start, ordered[i][1], d === parade ? 54 : 20))
  }
  return streets
}
