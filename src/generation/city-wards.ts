import { cityClearance, citySections, crossesCityWall } from '../city-wall.ts'
import type { CityWall } from '../fort.ts'
import { random } from '../random.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import { cityBridges, cityChannelClear, cityRiver } from './city-river.ts'
import type { settlementRoutes } from './settlement-plan.ts'
import { approachMargin, districtBounds } from './settlement-size.ts'
import { districtSquare } from './settlement-squares.ts'
import { segmentDepth, segmentIndex, type Segment } from './world-grid.ts'
import type { WorldSite, WorldSurface } from './world-network.ts'
import type { Ridge } from './world-scenery.ts'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const offset = (a: Point, angle: number, length: number) => ({
  x: a.x + Math.cos(angle) * length, y: a.y + Math.sin(angle) * length,
})
const local = (site: Point, p: Point) => ({ x: p.x - site.x, y: p.y - site.y })
const origin = { x: 0, y: 0 }
export const wardReserve = 960

// Leave the opening and tightly packed towns alone. An expanded ordinary city
// still needs to fit between its neighbors at their maximum growth.
export function reserveWards(sites: WorldSite[], spacing: ReadonlyMap<number, number>, water: readonly Segment[], ridges: Ridge[]) {
  const rivers = segmentIndex(water, wardReserve, wardReserve)
  const peaks = segmentIndex(ridges.map(a => ({ a, b: a, radius: a.radius })), wardReserve, wardReserve)
  const cities = sites.filter(s => s.kind === 'Metropolis')
  for (const site of sites) {
    if (site.kind === 'Metropolis') {
      site.wards = []
      continue
    }
    if (site.footprint.scale !== 'city' && site.kind !== 'Citadel' || site.bank || site.cliff
      || spacing.get(site.id)! < 2 * wardReserve || Math.hypot(site.x, site.y) < 4000) continue
    if (cities.some(c => distance(c, site) < wardReserve + districtBounds(c).width / 2 - approachMargin)) continue
    const { x, y } = site
    if (segmentDepth(x, y, rivers(x, y)) > -wardReserve || segmentDepth(x, y, peaks(x, y)) > -wardReserve) continue
    site.wards = []
    site.outworkReserve = site.kind === 'Citadel' ? 264 : 420
  }
}

// Survey only routes, before buildings and movement grids. Put the feature in
// a free sector between approaches, favoring a valley for water and a summit for rock.
export function planWards(world: WorldSurface, sites: WorldSite[], rivers: Segment[], roads: Segment[], ridges: Ridge[],
  branches: Segment[], survey: typeof settlementRoutes) {
  for (const site of sites) {
    if (!site.wards || site.col === -2) continue
    const { streets, cityWall, edge } = survey(world, site)
    const roll = random(site.seed ^ 0x31da)
    let radius = site.giant ? 225 + roll(46) : site.kind === 'Metropolis' ? 120 + roll(35) : 76 + roll(20)
    const reach = site.giant ? 1670 : site.kind === 'Metropolis' ? 1320 : 620
    const kind = roll(4) === 0 ? 'peak' : site.race === 'demons' && roll(4) ? 'lava' : 'lake'
    const start = roll(64)
    const candidates: { p: Point, angle: number, score: number }[] = []
    const walls = cityWall ? citySections(cityWall) : []
    // Keep a smaller landmark if several roads converge on the capital.
    for (;;) {
      for (let i = 0; i < 48; i++) {
        const angle = start + i * Math.PI / 24
        const center = offset(origin, angle, reach)
        if (streets.some(s => distanceToSegmentSquared(center, s.a, s.b) < (radius + s.radius + 68) ** 2)
          || walls.some(p => distance(p, center) < radius + 100)) continue
        const p = offset(site, angle, reach)
        const elevation = world.relief.elevation(p.x, p.y)
        const score = (kind === 'peak' ? elevation : -elevation) + roll(160)
        candidates.push({ p, angle, score })
      }
      if (candidates.length || !site.giant || radius <= 100) break
      radius -= 48
    }
    candidates.sort((a, b) => b.score - a.score)
    if (!candidates.length) continue
    let choice = candidates[0]
    if (site.giant && kind === 'lake' && site.seed % 4) {
      const near = (s: Segment) => distanceToSegmentSquared(site, s.a, s.b) < 5600 ** 2
      const streams = rivers.filter(near), routes = roads.filter(near)
      for (const candidate of candidates) {
        site.landmark = { ...candidate.p, radius, kind }
        const channel = cityRiver(site, streams, sites, routes, ridges)
        if (!channel.length) continue
        site.channel = channel
        if (streets.every(s => cityChannelClear(site, s.a, s.b, s.radius + 54))) {
          choice = candidate
          branches.push(...channel)
          break
        }
        delete site.channel
      }
    }
    const { p, angle } = choice
    site.landmark = { ...p, radius, kind: site.channel ? 'river' : kind }
    if (kind === 'peak') {
      ridges.push({ ...p, radius, depth: radius * .62, rise: radius * 1.14, seed: site.seed, biome: site.biome, lean: 0 })
    }
    const wards: NonNullable<WorldSite['wards']>[number][] = [{ ...p, radius: radius + (site.giant ? 310 : 165) }]
    if (site.giant) {
      // Unequal arms turn at the shoreline or run on along a trade route.
      const bend = roll(2) ? 1 : -1
      const arms = [[1, 2, 3, 4], [1, 2.5, 5, 7.5], [1, 5, 6, 7], [1, 4, 5, 9]][roll(4)]
      for (const arm of arms) {
        const heading = angle + bend * (arm * Math.PI / 5 + (roll(19) - 9) / 100)
        const size = 365 + roll(151)
        wards.push({ ...offset(site, heading, edge - size - roll(265)), radius: size })
      }
      if (site.regiments) {
        // Surveyed suburban lanes need their own land between the longer arms.
        // Keep each claim inside the original road cut, including on a curved approach.
        const radius = 280
        for (const { a, b, kind } of streets) {
          if (kind !== 'lane' || distance(origin, b) < edge - 400) continue
          const count = Math.ceil(distance(a, b) / radius)
          for (let i = 0; i < count; i++) {
            const t = (i + .5) / count
            const x = a.x + t * (b.x - a.x), y = a.y + t * (b.y - a.y)
            const scale = Math.min(1, (edge - radius) / Math.hypot(x, y))
            const center = { x: site.x + x * scale, y: site.y + y * scale }
            if (wards.some(w => distance(w, center) < w.radius - 240)) continue
            wards.push({ ...center, radius, roadside: true })
          }
        }
      }
    }
    site.wards = wards
  }
}

export function wardStreets(site: WorldSite, streets: Street[], city: CityWall | undefined, edge: number) {
  const marker = site.landmark
  if (!marker || !site.wards?.length) return streets
  const center = local(site, marker)
  const angle = Math.atan2(center.y, center.x)
  const radius = marker.radius
  const size = radius + (site.giant ? 100 : 61)
  const walls = city && citySections(city)
  const lines = [...streets]
  const access = streets.flatMap(s => [s.a, s.b]).filter(p => !city || cityClearance(city, p.x, p.y) < -16)
  function clear(a: Point, b: Point, margin = 50) {
    return distance(origin, b) < edge - 10 && distanceToSegmentSquared(center, a, b) >= (radius + margin) ** 2
      && (!walls || !crossesCityWall(walls, a, b, 12)) && cityChannelClear(site, a, b, margin)
  }
  function link(a: Point, b: Point, kind: Street['kind']) {
    if (distance(a, b) < 1) return
    lines.push({ a, b, kind, radius: kind === 'lane' ? 6 : 13, surface: kind === 'lane' ? 'trail' : 'gravel' })
  }
  function connect(points: Point[]) {
    let best = Infinity, start: Point | undefined, end: Point | undefined
    for (const a of access) for (const b of points) {
      const d = distance(a, b)
      if (d < best && clear(a, b)) {
        best = d
        start = a
        end = b
      }
    }
    if (!start || !end) return false
    link(start, end, 'secondary')
    access.push(...points)
    return true
  }
  const deck = cityBridges(site)[0]
  const ring = Array.from({ length: 16 }, (_, i) => offset(center, angle + (i + 1) * Math.PI / 8, size))
  if (deck) {
    ring.pop()
    const ends = [local(site, deck.a), local(site, deck.b)].sort((a, b) => distance(a, ring[0]) - distance(b, ring[0]))
    ring.unshift(ends[0])
    ring.push(ends[1])
  }
  if (connect(ring)) {
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]
      if ((deck && i === ring.length - 1) || clear(a, b)) link(a, b, 'secondary')
      if (!site.giant || i % 2 || deck && !i) continue
      const heading = Math.atan2(a.y - center.y, a.x - center.x)
      const fork = offset(a, heading, 144)
      if (!clear(a, fork)) continue
      link(a, fork, 'lane')
      for (const sign of [-1, 1]) {
        const tip = offset(fork, heading + sign * Math.PI / 2, 132)
        if (clear(fork, tip)) link(fork, tip, 'lane')
      }
    }
  }
  for (const [index, ward] of site.wards.entries()) {
    if (!index || ward.roadside) continue
    const hub = local(site, ward)
    const direction = Math.atan2(hub.y, hub.x) + (mix(site.seed ^ index) % 70 - 35) / 100
    const point = (along: number, across: number) => offset(offset(hub, direction, along), direction + Math.PI / 2, across)
    if (!connect([hub])) continue
    for (const sign of [-1, 1]) {
      let last = hub
      for (let j = 1; j <= 2; j++) {
        const row = sign * j * 148
        const cross = point(row, 0)
        if (!clear(last, cross)) break
        if (sign === 1 && j === 1 && clear(last, cross, 88)) lines.push(districtSquare(last, cross, index % 2 ? 40 : 26))
        else link(last, cross, 'secondary')
        last = cross
        for (const side of [-1, 1]) {
          const setback = mix(site.seed ^ (index * 31 + sign * j * 7 + side)) % 105
          const tip = point(row, side * (ward.radius - 85 - setback - 45 * (j - 1)))
          if (clear(cross, tip)) link(cross, tip, 'lane')
        }
      }
    }
  }
  return lines
}
