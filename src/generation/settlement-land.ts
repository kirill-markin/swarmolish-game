import { giantReserve, metropolisSize } from './settlement-size.ts'
import { identity, mix } from './campaign-base.ts'
import { random } from '../random.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import type { Point } from '../world.ts'
import { segmentIndex, type Segment } from './world-grid.ts'
import type { WorldRoad, WorldSite } from './world-network.ts'
import type { WorldRelief } from './world-relief.ts'
import { cliffSetback, ridgeTerrain, type Ridge } from './world-scenery.ts'

export type Riverfront = { normal: Point, offset: number, crossing: boolean }

export function bankPoint({ normal: n }: Riverfront, across: number, along: number) {
  return { x: n.x * across - n.y * along, y: n.y * across + n.x * along }
}

export function townBridge(site: WorldSite, bank: Riverfront) {
  const end = (distance: number) => {
    const p = bankPoint(bank, bank.offset + distance, 0)
    return { x: site.x + p.x, y: site.y + p.y }
  }
  return { a: end(-48), b: end(48), radius: 29, surface: 'gravel' as const, bridge: true, local: true }
}

// Extend the drainage network after ranking so tributaries cannot change campaign IDs or road costs.
export function settlementLand(sites: WorldSite[], roads: Omit<WorldRoad, 'pieces'>[], rivers: Segment[],
  ridges: Ridge[], relief: WorldRelief, preserved: number | undefined) {
  const candidates = sites.filter(s => s.id !== identity(-1, 0) && ['Village', 'Town', 'City', 'Castle', 'Stronghold'].includes(s.kind))
  const near = segmentIndex(candidates.map(a => ({ a, b: a, radius: 1550 })), 0, 1152)
  const mouths = new Map<WorldSite, Point>()
  const distance = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
  for (const { b } of rivers) {
    for (const { a } of near(b.x, b.y)) {
      const current = mouths.get(a)
      if (distance(a, b) < (current ? distance(a, current) : 1550 ** 2)) mouths.set(a, b)
    }
  }
  const roadsNear = segmentIndex(roads.flatMap(({ points }) => points.slice(1).map((b, i) =>
    ({ a: points[i], b, radius: 540 }))), 0)
  const rock = ridgeTerrain(ridges)
  const { reserve } = metropolisSize(relief.layout)
  const nearby = segmentIndex(sites.map(a => ({ a, b: a, radius: a.giant ? giantReserve : a.kind === 'Metropolis' ? reserve : 710 })), 0)
  const branches: Segment[] = []
  const occupied = segmentIndex<Segment>([], 64)
  for (const site of candidates) {
    const { x, y, seed, kind, biome } = site
    if (Math.hypot(x, y) < 2800) continue
    const roll = random(seed ^ 0x564f2)
    const roads = roadsNear(x, y)
    if ((kind === 'Stronghold' || kind === 'Castle') && roll(3) && roads.every(({ a, b }) =>
      distanceToSegmentSquared({ x, y: y - 245 }, a, b) > 226 ** 2)) {
      if (site.id === preserved) continue
      site.cliff = true
      ridges.push({ x, y: y - cliffSetback, radius: 224, depth: 94, rise: 165 + roll(96), lean: 0, seed, biome })
      continue
    }
    // A broad pass can support a ribbon settlement when both hills leave the trade route clear.
    if ((kind === 'Town' || kind === 'Village') && mix(seed ^ 0x16a8) % 4 === 0 && relief.elevation(x, y) > 400
      && roads.every(({ a, b }) => distanceToSegmentSquared({ x, y: y - 320 }, a, b) > 238 ** 2
        && distanceToSegmentSquared({ x, y: y + 370 }, a, b) > 230 ** 2)) {
      if (site.id === preserved) continue
      site.valley = true
      ridges.push({ x, y: y - 320, radius: 213, depth: 94, rise: 198 + roll(125), lean: roll(42) - 21, seed, biome },
        { x, y: y + 370, radius: 202, depth: 83, rise: 88 + roll(36), lean: roll(40) - 20, seed: mix(seed), biome })
      continue
    }
    const mouth = mouths.get(site)
    if (!mouth || !['Village', 'Town', 'City'].includes(kind) || (kind === 'Village' && roll(3))) continue
    const length = Math.sqrt(distance(mouth, site))
    const offset = kind === 'Village' ? 138 : kind === 'Town' ? 162 : 186
    const side = roll(2) ? 1 : -1
    for (const sign of [side, -side]) {
      const normal = { x: sign * (mouth.y - y) / length, y: sign * (x - mouth.x) / length }
      const bank = { normal, offset, crossing: kind !== 'Village' || !!roll(2) }
      const reach = kind === 'Village' ? 312 : 444
      // Regional roads must all enter on the keep bank. The far bank has one controlled approach.
      if (roads.some(({ a, b }) => {
        if (distanceToSegmentSquared(site, a, b) > (reach + 20) ** 2) return false
        const dx = b.x - a.x, dy = b.y - a.y
        const dot = (x - a.x) * dx + (y - a.y) * dy
        const len = dx * dx + dy * dy
        const half = Math.sqrt(Math.max(0, (reach + 20) ** 2 * len - ((x - a.x) * dy - (y - a.y) * dx) ** 2))
        const t = Math.max(0, Math.min(1, (dot + (dx * normal.x + dy * normal.y > 0 ? half : -half)) / len))
        return (a.x + t * dx - x) * normal.x + (a.y + t * dy - y) * normal.y > offset - 68
      })) continue
      const path: Segment[] = []
      const spring = reach + 100 + seed % 115
      const steps = Math.ceil((length + spring) / 72)
      let start: Point | undefined
      let clear = true
      for (let i = 0; i <= steps; i++) {
        const d = (length + spring) * i / steps - spring
        const bend = Math.max(0, Math.min(1, (d - reach) / (length - reach)))
        const curve = Math.min(1, Math.abs(d) / 180) * 14 * Math.sin(d / 83) + Math.max(0, -d - reach) * .44
        const p = bankPoint(bank, (offset + curve) * (1 - bend), d * sign)
        const end = i === steps ? mouth : { x: x + p.x, y: y + p.y }
        if (rock(end.x, end.y, 52) || nearby(end.x, end.y).some(({ a, radius }) => a !== site && distance(a, end) < radius ** 2)
          || occupied(end.x, end.y).some(s => distanceToSegmentSquared(end, s.a, s.b) < 64 ** 2)) {
          clear = false
          break
        }
        if (start) path.push({ a: start, b: end, radius: Math.min(17, 1 + 4 * i) })
        start = end
      }
      if (!clear || relief.elevation(x, y) < relief.elevation(mouth.x, mouth.y) - 60) continue
      // Reserve even a recorded district’s channel so its neighbors keep the same layout.
      for (const piece of path) occupied.add(piece)
      if (site.id === preserved) break
      site.bank = bank
      branches.push(...path)
      break
    }
  }
  return branches
}
