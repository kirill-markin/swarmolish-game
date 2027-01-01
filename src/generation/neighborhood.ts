import { ornament, ornamentStyles, type Ornament } from '../content/ornaments.ts'
import { settlementMoat } from '../city-moat.ts'
import { wardClearance, cityClearance, cityGeometry, citySections } from '../city-wall.ts'
import { overlapsWater, protectedGround } from '../fort.ts'
import { distanceToSegmentSquared, obstruction, pathWidth, type Plot, type Street, type Terrain } from '../terrain.ts'
import { projection, producerDoor, siteFootprint, siteSpec, type Level, type Point } from '../world.ts'
import { mix } from './campaign-base.ts'
import { courtyards } from './courts.ts'
import { quarters } from './quarters.ts'
import { postRadius } from './recruits.ts'
import { squareKind, squarePoint, squareStalls } from './settlement-squares.ts'
import { segmentIndex, type Segment } from './world-grid.ts'
import type { WorldBattle } from './world-settlements.ts'

export const propRadius = { lamp: 5, sign: 8, well: 10, stall: 14, fence: 12, cart: 13, yard: 8, crate: 9, bench: 11, planter: 10 }
export type Prop = Point & { kind: keyof typeof propRadius, variant?: number }
export type PropBlock = { left: number, top: number, right: number, bottom: number, props: Prop[] }

const directions = Array.from({ length: 64 }, (_, i) => ({
  x: Math.cos(i * Math.PI / 32), y: Math.sin(i * Math.PI / 32),
}))

function tooClose(p: Point, segments: readonly Segment[], gap: number) {
  for (const { a, b, radius } of segments) {
    if (distanceToSegmentSquared(p, a, b) < (radius + gap) ** 2) return true
  }
  return false
}

function junctions(streets: readonly Street[]) {
  const ends = new Map<string, { point: Point, count: number }>()
  const points: Point[] = []
  for (const [i, { a, b }] of streets.entries()) {
    for (const point of [a, b]) {
      const key = point.x + ',' + point.y
      const end = ends.get(key)
      if (end) end.count++
      else ends.set(key, { point, count: 1 })
    }
    // A crossing need not split either lane in the recorded layout.
    const dx = b.x - a.x, dy = b.y - a.y
    for (let j = 0; j < i; j++) {
      const { a: c, b: d } = streets[j]
      const u = d.x - c.x, v = d.y - c.y
      const cross = dx * v - dy * u
      if (!cross) continue
      const t = ((c.x - a.x) * v - (c.y - a.y) * u) / cross
      const s = ((c.x - a.x) * dy - (c.y - a.y) * dx) / cross
      if (t > 0 && t < 1 && s > 0 && s < 1) points.push({ x: a.x + t * dx, y: a.y + t * dy })
    }
  }
  for (const { point, count } of ends.values()) if (count >= 3) points.push(point)
  return points
}

type District = Level & { terrain: Terrain & { world: WorldBattle } }

export function neighborhood(level: District, streets: readonly Street[], plots: readonly Plot[]) {
  const { seed, buildings, towers, guards, fort, cityWall, terrain } = level
  const { world } = terrain
  const sites = [...buildings, ...towers].map((p, index) => {
    const spec = siteSpec(level, index)
    return { ...p, ...siteFootprint(p, spec), art: spec.art }
  })
  const moat = fort && settlementMoat(fort, buildings[fort.keep], level.cityWall)
  const exits = segmentIndex(guards.map(home => {
    const size = postRadius(home.creature)
    const door = home.reserveFor === undefined ? home : producerDoor(level, home.reserveFor, size)
    return { a: door, b: home, radius: size }
  }), 24, 96)
  // Cover both the town boundary test and the shadow of tall roofs.
  const buildingsAt = segmentIndex(sites.map(a => ({
    a, b: a, radius: Math.max(a.radius + 125, a.height / projection),
  })), 0, 128)
  const roads = segmentIndex(world.roads, 24, 48)
  // Use the finished local samples for setbacks, including frontage paths on reload.
  const paths = segmentIndex([...streets, ...(terrain.paths ?? []).map(a => ({ a, b: a, radius: pathWidth }))], 24, 48)
  const beds = segmentIndex(plots.map(a => ({ a, b: a, radius: Math.max(a.width, a.height) / 2 })), 24, 64)
  const props: Prop[] = []
  const propsAt = segmentIndex<Segment & { a: Prop }>([], 70, 64)
  function addProp(p: Prop) {
    props.push(p)
    propsAt.add({ a: p, b: p, radius: propRadius[p.kind] })
  }
  function fits(p: Point, kind: Prop['kind'] | 'ornament') {
    const size = kind === 'ornament' ? 10 : propRadius[kind]
    const { x, y } = p
    for (const { a } of beds(x, y)) {
      if (Math.abs(x - a.x) < a.width / 2 + size + 3 && Math.abs(y - a.y) < a.height / 2 + size + 3) return false
    }
    if (tooClose(p, paths(x, y), size + 5.25)) return false
    const px = x + world.origin.x, py = y + world.origin.y
    if (tooClose({ x: px, y: py }, roads(px, py), size + 5)) return false
    if (obstruction(level, x, y, size + 2) || protectedGround(level, x, y, size + 8)
      || (moat && overlapsWater(moat, x, y, size + 6))) return false
    if (cityWall) {
      const gap = cityClearance(cityWall, x, y)
      if (wardClearance(cityWall, x, y) < size + 8) return false
      if (gap < size + 8 && gap > -size - 8 - cityGeometry.thickness) return false
    }
    if (buildingsAt(x, y).some(({ a: site }) => (x - site.x) ** 2 + (y - site.y) ** 2 < (site.radius + size + 11) ** 2
      || kind !== 'lamp' && y < site.y && (site.y - y) * projection < site.height && Math.abs(x - site.x) < site.radius + size
      || Math.abs(x - site.x) < size + 9 && y >= site.y && y < site.y + site.radius + size + 25)) return false
    if (tooClose(p, exits(x, y), size + 8)) return false
    return !tooClose(p, propsAt(x, y), size + 10)
  }

  function place(kind: Prop['kind'], at: Point, start: number, end: number) {
    // Narrow spaces beside the gates need a finer search than open yards.
    const stride = kind === 'lamp' ? 1 : 2
    const phase = mix(seed ^ Math.imul(at.x, 511) ^ Math.imul(at.y, 371)) % directions.length
    for (let r = start; r <= end; r += 4 * stride) {
      for (let i = 0; i < directions.length; i += stride) {
        const direction = directions[(phase + i * 11) % directions.length]
        const x = Math.round(at.x + r * direction.x), y = Math.round(at.y + r * direction.y)
        if (fits({ x, y }, kind)) {
          addProp({ x, y, kind })
          return true
        }
      }
    }
    return false
  }

  const walls = cityWall ? citySections(cityWall) : []
  for (const gate of walls) if (gate.gate) place('lamp', gate, 28, 64)
  if (fort) place('lamp', fort.gate, 28, 64)
  for (const s of streets) {
    const square = squareKind(s)
    if (square === 'market') {
      for (const p of squareStalls(s)) {
        // The reserved frontages stay fixed. Move individual counters within them.
        const n = mix(seed ^ Math.imul(p.x, 61) ^ Math.imul(p.y, 37))
        const counter = { x: Math.round(p.x) + n % 11 - 5, y: Math.round(p.y) + (n >>> 8) % 11 - 5 }
        if (fits(counter, 'stall')) addProp({ ...counter, kind: 'stall' })
        else if (fits(p, 'stall')) addProp({ ...p, kind: 'stall' })
        else place('stall', p, 8, 40)
      }
    } else if (square === 'civic') place('well', squarePoint(s, .5, s.radius + 20), 0, 40)
    else if (square === 'parade') {
      for (const side of [-1, 1]) place('lamp', squarePoint(s, .5, side * (s.radius + 14)), 0, 20)
    }
  }
  const corners = junctions(streets)
  for (const p of corners) {
    if (!propsAt(p.x, p.y).some(({ a: q }) => q.kind === 'lamp' && Math.hypot(p.x - q.x, p.y - q.y) < 70)) place('lamp', p, 20, 44)
  }
  const main = streets.filter(s => s.kind === 'main').map(s => s.a)
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
  main.some(p => place('well', p, 30, 62))
  if (sites.length >= 5) {
    main.some(p => place('stall', p, 34, 66))
    if (sites.length >= 30) main.some(p => place('stall', p, 34, 66))
  }
  const forks = corners.length ? corners : main
  forks.some(p => place('sign', p, 26, 50))
  for (const site of sites) {
    if (site.art === 'mill' || site.art === 'workshop' || site.art === 'stables') {
      place('cart', site, site.radius + 25, site.radius + 58)
    }
    if (world.water.layout >= 10 && sites.length >= 16) {
      for (const kind of quarters[site.art]?.props ?? []) place(kind, site, site.radius + 25, site.radius + 58)
    }
  }
  const fenceStep = world.water.layout >= 9 ? Math.max(1, Math.ceil(plots.length / 4)) : 1
  for (let i = 0; i < plots.length; i += fenceStep) {
    const plot = plots[i]
    const edge = Math.ceil(Math.min(plot.width, plot.height) / 2)
    place('fence', plot, edge + 16, edge + 32)
  }
  const urban = streets.some(s => squareKind(s))
  for (const [i, site] of sites.entries()) {
    const home = site.art === 'house' || site.art === 'hut' || urban && (site.art === 'cottage' || site.art === 'lodge')
    if (home && mix(seed ^ i) % 3 === 0) {
      place('yard', site, site.radius + 20, site.radius + 42)
    }
  }

  const style = ornamentStyles[level.race]
  const ornaments: Ornament[] = []
  const ornamentsAt = segmentIndex<Segment>([], 34, 64)
  function addOrnament(p: Ornament) {
    ornaments.push(p)
    ornamentsAt.add({ a: p, b: p, radius: 0 })
  }
  function canPlace(p: Point) {
    return !tooClose(p, ornamentsAt(p.x, p.y), 34) && fits(p, 'ornament')
  }
  function inTown({ x, y }: Point) {
    if (cityWall && cityClearance(cityWall, x, y) >= 0) return true
    let nearby = 0
    for (const { a: site } of buildingsAt(x, y)) {
      if ((x - site.x) ** 2 + (y - site.y) ** 2 < (site.radius + 125) ** 2 && ++nearby === 2) return true
    }
    return false
  }
  if (cityWall) {
    for (const { x, y, kind } of courtyards(seed, cityWall, walls, streets, sites, fits)) {
      if (kind === 'ornament') addOrnament(ornament({ x, y }, style.court, 14 + mix(seed ^ x ^ y) % 8))
      else addProp({ x, y, kind })
    }
  }
  // Place complete diamonds in open yards, aligned with the two axes of the walls.
  const gardens = ornaments.length + Math.ceil(sites.length / 6) * 4
  for (const site of sites) {
    if (ornaments.length >= gardens) break
    for (let i = 0; i < directions.length; i += 4) {
      const { x: dx, y: dy } = directions[i]
      const x = Math.round(site.x + dx * (site.radius + 88))
      const y = Math.round(site.y + dy * (site.radius + 88))
      if (cityWall ? cityClearance(cityWall, x, y) < 40 : !inTown({ x, y })) continue
      const group = [{ x: x - 40, y }, { x, y: y - 40 }, { x: x + 40, y }, { x, y: y + 40 }]
      if (!group.every(canPlace)) continue
      for (const p of group) addOrnament(ornament(p, style.park, 16))
      break
    }
  }
  for (const [i, street] of streets.entries()) {
    const { a, b, radius, kind } = street
    const row = mix(seed ^ Math.imul(i + 1, 0x69543))
    if (squareKind(street) === 'sanctum' || kind === 'lane' && row % 3 === 0) continue
    const length = Math.hypot(a.x - b.x, a.y - b.y)
    const spacing = 38 + row % 11
    const count = Math.min(9, Math.floor(length / spacing))
    const motif = row & 64 ? style.tall : style.avenue
    for (const side of [-1, 1]) {
      if (kind === 'lane' && side === (row & 32 ? 1 : -1)) continue
      for (let j = 0; j < count; j++) {
        const t = .5 + (j - (count - 1) / 2) * spacing / length
        const p = squarePoint(street, t, side * (radius + 17))
        const x = Math.round(p.x), y = Math.round(p.y)
        if ((cityWall || kind === 'lane') && !inTown({ x, y })) continue
        if (canPlace({ x, y })) {
          addOrnament(ornament({ x, y }, motif, 12 + mix(row ^ j) % 12))
        }
      }
    }
  }
  const blocks = new Map<string, PropBlock>()
  for (const prop of props) {
    const swatch = mix(seed ^ Math.imul(prop.x, 763) ^ Math.imul(prop.y, 997))
    let used = 0
    const left = Math.floor(prop.x / 128) * 128
    const top = Math.floor(prop.y * projection / 128) * 128
    for (let x = left - 128; x <= left + 128; x += 128) {
      for (let y = top - 128; y <= top + 128; y += 128) {
        const block = blocks.get(x + ',' + y)
        if (!block) continue
        for (const other of block.props) {
          if (other.kind === prop.kind && (other.x - prop.x) ** 2 + (other.y - prop.y) ** 2 < 108 ** 2) {
            used |= 1 << other.variant!
          }
        }
      }
    }
    let variant = (swatch + 2) % 4
    while (used !== 15 && (used & (1 << variant))) variant = (variant + 1) % 4
    prop.variant = variant
    const key = left + ',' + top
    if (!blocks.has(key)) blocks.set(key, { left, top, right: left + 128, bottom: top + 128, props: [] })
    blocks.get(key)!.props.push(prop)
  }
  return { props: [...blocks.values()], ornaments }
}
