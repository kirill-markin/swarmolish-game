import { cityGeometry, citySectionAt, citySections } from '../city-wall.ts'
import { buildingCatalogs } from '../content/buildings.ts'
import { materialAt } from '../content/materials.ts'
import { enclose, fortPoint, fortRadius, worldPoint, type CityWall } from '../fort.ts'
import { random } from '../random.ts'
import { tile, type Street } from '../terrain.ts'
import type { Level, Point } from '../world.ts'
import { resolveSettings } from './dimensions.ts'
import { levelRoll, materialHp } from './level-recipe.ts'
import { approachMargin, districtBounds, settlement } from './settlement-size.ts'
import { clipSettlementRoads, settlementEdge, type Approach } from './settlement-roads.ts'
import { settlementLots } from './settlement-lots.ts'
import type { WorldSite, WorldSurface } from './world-network.ts'

type Roll = ReturnType<typeof random>
type Side = 0 | 1 | 2 | 3
type Block = { columns: number, rows: number }
const sides: Side[] = [0, 1, 2, 3]
const center = Object.freeze({ x: 0, y: 0 })
const { span } = cityGeometry
const mainRadius = 13
const roadClearance = Math.ceil(cityGeometry.thickness / 2 + fortRadius(cityGeometry, mainRadius))

// Clockwise, matching the local axes and section order of a CityWall.
function onSide(side: Side, across: number, along: number): Point {
  const sign = side < 2 ? 1 : -1
  const u = side % 2 ? across : along, v = side % 2 ? along : -across
  return worldPoint(center, sign * u, sign * v, cityGeometry)
}

function radial(p: Point, distance: number): Point {
  const scale = distance / Math.hypot(p.x, p.y)
  return { x: p.x * scale, y: p.y * scale }
}

function heading({ columns, rows }: Block, p: Point) {
  const { x, y } = fortPoint(center, p.x, p.y, cityGeometry)
  const u = x / columns, v = y / rows
  const side: Side = Math.abs(u) > Math.abs(v) ? u > 0 ? 1 : 3 : v > 0 ? 2 : 0
  return { side, position: side % 2 ? v / u : -u / v }
}

function sideLength(block: Block, side: Side) {
  return side % 2 ? block.rows : block.columns
}

function sectionStart({ columns, rows }: Block, side: Side) {
  return [0, columns, columns + rows, 2 * columns + rows][side]
}

function layout(site: WorldSite) {
  const roll = random(site.seed ^ 0x7d24f6)
  const { scale } = site.footprint
  const walled = site.kind === 'Village' ? roll(8) === 0
    : site.kind === 'Town' ? roll(3) === 0 : site.kind === 'City' ? roll(5) !== 0 : scale !== 'farm'
  const catalog = walled && site.difficulty >= 3 ? buildingCatalogs[site.race].fortifications : undefined
  const edge = !catalog && scale !== 'farm' && scale !== 'village'
    ? settlement(site.kind).footprint.radius + 132 : settlementEdge(districtBounds(site))
  return { roll, edge, catalog }
}

function survey(world: WorldSurface, site: WorldSite, { edge, catalog }: ReturnType<typeof layout>) {
  const { scale } = site.footprint
  const { radius } = settlement(site.kind).footprint
  const height = (p: Point) => world.relief.elevation(site.x + p.x, site.y + p.y)
  const base = height(center)
  const grade = (p: Point) => Math.abs(height(p) - base)
  function dry(p: Point, margin: number) {
    const x = site.x + p.x, y = site.y + p.y
    const wet = world.water.wetness(x, y, height(p))
    return wet < -20 && world.fire(x, y, world.relief.inferno(x, y), wet) < -16 && !world.rockAt(x, y, margin)
  }
  const slopes = sides.map(side => grade(radial(onSide(side, 1, 0), radius)))
  const gentlest = sides.toSorted((a, b) => slopes[a] - slopes[b])
  // The long wall follows the gentler axis. Its far corners leave room
  // for a tangential road inside the circular cut.
  const [long, short] = catalog
    ? { farm: [5, 3], village: [12, 10], town: [15, 13],
      city: site.kind === 'City' ? [18, 16] : [19, 15], citadel: [24, 23] }[scale]
    : { farm: [5, 3], village: [11, 9], town: [13, 11], city: [17, 15], citadel: [21, 19] }[scale]
  const block = slopes[0] + slopes[2] < slopes[1] + slopes[3]
    ? { columns: short, rows: long } : { columns: long, rows: short }
  const wards = !!catalog && (scale === 'city' || scale === 'citadel')
  return { edge, block, grade, gentlest, dry, wards }
}

type Land = ReturnType<typeof survey>

function entrances(site: WorldSite, { block, gentlest, grade, wards }: Land, approaches: Approach[]) {
  const rank = { trail: 0, dirt: 1, gravel: 2, paving: 3 }
  const groups = new Map<Side, Approach[]>()
  for (const point of approaches.toSorted((a, b) =>
    rank[b.surface] - rank[a.surface] || b.radius - a.radius || grade(a) - grade(b))) {
    const { side } = heading(block, point)
    if (!groups.has(side)) groups.set(side, [])
    const roads = groups.get(side)!
    // Routes sharing the same final regional segment need only one local branch.
    if (!roads.some(p => Math.hypot(p.x - point.x, p.y - point.y) < 1e-6)) roads.push(point)
  }
  const minimum = { farm: 1, village: 1, town: 2, city: 3, citadel: 4 }[site.footprint.scale]
  for (const side of gentlest) {
    if (groups.size >= minimum) break
    if (!groups.has(side)) groups.set(side, [])
  }
  return [...groups].map(([side, roads]) => {
    const count = sideLength(block, side)
    const position = roads.length ? heading(block, roads[0]).position : 0
    const corner = wards ? 3 : 1
    const slot = Math.max(corner, Math.min(count - 1 - corner, Math.floor((position + 1) * count / 2)))
    const index = sectionStart(block, side) + slot
    const along = (slot + .5 - count / 2) * span
    const across = (side % 2 ? block.columns : block.rows) * span / 2
    return { side, roads, index, across, along }
  })
}

type Entrance = ReturnType<typeof entrances>[number]

function defenses(site: WorldSite, block: Block, entries: Entrance[], { catalog, roll }: ReturnType<typeof layout>) {
  if (!catalog) return {}
  const { scale } = site.footprint
  const { difficulty, seed } = site
  const { wallHp, moat } = resolveSettings(difficulty, levelRoll(seed, difficulty))
  const rampart = catalog.rampart[0], gate = catalog.gate[0]
  const tier = scale === 'village' || difficulty <= 5 ? 1 : scale === 'town' ? Math.min(9, difficulty) : difficulty
  const material = materialAt(rampart.materialSchedule, tier)
  const maxHp = materialHp(Math.max(28, Math.floor(wallHp)), material)
  const gates = entries.map(e => e.index)
  const posts = rampart.garrison && scale !== 'village' ? sides.map(side => sectionStart(block, side)) : []
  const cityWall: CityWall = {
    ...block, center, gates, posts, material, maxHp, gateMaxHp: Math.floor(.56 * maxHp),
    ...(posts.length && { garrison: rampart.garrison }),
  }
  if (scale !== 'citadel' && !(site.kind === 'Fortress' && wallHp)) return { cityWall }

  const offset = entries[0].side < 2 ? span : -span
  const fort: Level['fort'] = {
    ...enclose(center, 0, offset, maxHp),
    ...(moat && { moat: difficulty === 10 || roll(2) ? 'full' : offset > 0 ? 'left' : 'right' }),
    garrison: rampart.garrison,
    buildingIds: { rampart: rampart.contentId, gate: gate.contentId },
    materials: { rampart: material, gate: materialAt(gate.materialSchedule, tier) },
  }
  return { cityWall, fort }
}

function streetPlan(site: WorldSite, land: Land, entries: Entrance[], cityWall: CityWall | undefined,
  fort: Level['fort'], roll: Roll) {
  const { edge, grade, wards } = land
  // A lane and a row of houses fit between the gate junction and wall,
  // including the wall setback in the diagonal ground axes.
  const depth = wards ? 101 : span
  const { scale } = site.footprint
  const rural = scale === 'farm' || scale === 'village'
  const streets: Street[] = []
  const connections: { junction: Point, approaches: Approach[], gate?: number }[] = []
  function join(a: Point, b: Point, kind: Street['kind']) {
    if (a.x === b.x && a.y === b.y) return
    const radius = kind === 'lane' ? 6 : rural ? 8 : kind === 'main' ? mainRadius : 10
    const surface = kind === 'lane' ? 'trail' : rural ? 'dirt' : kind === 'main' ? 'paving' : 'gravel'
    streets.push({ a, b, radius, kind, surface })
  }

  const ring = fort ? fort.moat ? 142 : 118 : rural || cityWall ? 76 : 84
  const corners = sides.map(side => onSide(side, ring, -ring))
  const plazaSide = fort ? fort.gate.x > 0 ? 1 : 2 : entries[0].side
  const plazaOffset = fort ? plazaSide === 1 ? span : -span : 0
  const plaza = onSide(plazaSide, ring, plazaOffset)
  if (fort) {
    // Stay on the gate axis through the moat and into the attack courtyard.
    const door = onSide(plazaSide, 76, plazaOffset)
    join(door, plaza, 'main')
  }
  const junctions = sides.map(() => [] as { along: number, point: Point }[])
  junctions[plazaSide].push({ along: plazaOffset, point: plaza })

  for (const [i, entry] of entries.entries()) {
    const { side, roads, along, across } = entry
    const kind = i ? 'secondary' : 'main'
    const inset = rural ? 0 : Math.min(ring - 24, Math.max(24 - ring, along))
    const inner = onSide(side, ring, inset)
    junctions[side].push({ along: inset, point: inner })
    let start = inner
    if (cityWall) {
      const gate = citySectionAt(cityWall, entry.index)
      const inside = onSide(side, across - depth, along)
      start = onSide(side, across + span, along)
      join(inner, inside, kind)
      join(inside, { x: gate.x, y: gate.y }, kind)
      join({ x: gate.x, y: gate.y }, start, kind)
      if (wards) {
        const extent = sideLength(land.block, side) * span / 2 - depth
        for (const sign of [-1, 1]) {
          const end = onSide(side, across - depth, sign * extent)
          join(inside, end, 'lane')
          // Give archers a path up to the north post.
          if (sign < 0 && side === 0) join(end, onSide(side, across - 56, -extent - depth + 56), 'lane')
        }
      }
    }
    const direction = roads[0] ?? onSide(side, 1, 0)
    // Keep every segment of this fan in the same exterior half-plane,
    // including tangential roads skimming a corner.
    const outside = (p: Point, distance: number) => {
      if (!cityWall) return radial(p, distance)
      const axes = fortPoint(center, p.x, p.y, cityGeometry)
      const normal = Math.abs(side % 2 ? axes.x : axes.y)
      const minimum = (across + roadClearance) * Math.hypot(p.x, p.y) / normal
      return radial(p, Math.max(distance, minimum))
    }
    const fork = outside(direction, edge - (rural ? 48 : 84))
    connections.push({ junction: fork, approaches: roads, ...(cityWall && { gate: entry.index }) })
    join(start, fork, kind)
    if (!roads.length) join(fork, radial(direction, edge - 12), kind)
    for (const [j, road] of roads.entries()) {
      join(fork, { x: road.x, y: road.y }, j ? 'secondary' : kind)
    }
    if (scale === 'farm') continue
    for (const sign of [-1, 1]) {
      if (wards && i && scale === 'city' && (roads.length ? sign < 0 : !fort)) continue
      if (rural && !cityWall && (sign < 0 || roads.length > 1)) continue
      const length = Math.min(edge - 48, Math.hypot(fork.x, fork.y))
      const half = sideLength(land.block, side) * span / 2
      const wing = (part: number) => outside(onSide(side, across, sign * half * part), length)
      const near = wing(.47), far = wing(.86)
      const end = grade(far) > grade(near) + 50 || rural ? near : far
      if (Math.hypot(end.x - fork.x, end.y - fork.y) < 52) continue
      const bend = outside({ x: (fork.x + end.x) / 2, y: (fork.y + end.y) / 2 }, length - roll(20))
      join(fork, bend, 'lane')
      join(bend, end, 'lane')
    }
  }

  if (wards && entries.length < 4) {
    const side = sides.find(s => !entries.some(e => e.side === s))!
    const across = (side % 2 ? land.block.columns : land.block.rows) * span / 2 - depth
    const extent = sideLength(land.block, side) * span / 2 - depth
    join(onSide(side, across, -extent), onSide(side, across, extent), 'lane')
  }
  // Keep the shorter route from the principal entrance to the plaza wide,
  // even when a bridge fixes the plaza on another face of the inner fort.
  const mainSide = entries[0].side
  const opposite = Math.abs(mainSide - plazaSide) === 2
  for (const side of sides) {
    if (scale === 'farm' && entries.length === 1) break
    const stops = junctions[side].sort((a, b) => a.along - b.along)
    const points = [corners[side], ...stops.map(s => s.point), corners[(side + 1) % 4]]
    const broad = side === plazaSide || side === mainSide || (opposite && side === (mainSide + 1) % 4)
    for (let i = 1; i < points.length; i++) join(points[i - 1], points[i], broad ? 'main' : 'lane')
  }
  return { streets, plaza, connections }
}

// Ridges leave 470 units clear. Reserve the road radius and one tile for
// sampling. Only citadels can reach beyond this circle into the 610-unit clearing.
const dryReserve = 444
function clearGround(land: Land, streets: Street[], city: CityWall | undefined) {
  if (land.edge <= dryReserve) return true
  const clear = (p: Point, margin: number) => p.x ** 2 + p.y ** 2 <= dryReserve ** 2 || land.dry(p, margin)
  if (city && citySections(city).some(section => !clear(section, 24))) return false
  return streets.every(({ a, b, radius }) => {
    const steps = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / tile)
    for (let i = 0; i <= steps; i++) {
      const p = { x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }
      if (!clear(p, radius + tile)) return false
    }
    return true
  })
}

export { settlementEdge }

export function regionalEdge(world: WorldSurface, site: WorldSite) {
  if (!site.id) return 0
  const { scale } = site.footprint
  const edge = scale === 'town' || scale === 'city' ? layout(site).edge : settlementEdge(districtBounds(site))
  return edge <= dryReserve ? edge : settlementRoutes(world, site).edge
}

export function settlementRoutes(world: WorldSurface, site: WorldSite) {
  if (!site.id) throw new RangeError('The opening raid has its own clearing')
  const initial = layout(site)
  const land = survey(world, site, initial)
  const { columns, rows } = land.block
  const reach = 2 * (land.edge + approachMargin)
  const nearby = world.nearbyRoads(site.x, site.y, reach, reach)
  const maxInset = Math.max(0, Math.ceil((land.edge - dryReserve) / (2 * tile)))
  for (let inset = 0; inset <= maxInset; inset++) {
    const edge = land.edge - inset * 2 * tile
    const block = { columns: columns - inset, rows: rows - inset }
    const candidate = { ...land, edge, block }
    const design = inset ? layout(site) : initial
    const { roads, approaches } = clipSettlementRoads(site, edge, nearby)
    const entries = entrances(site, candidate, approaches)
    const { cityWall, fort } = defenses(site, block, entries, design)
    const { streets, plaza, connections } = streetPlan(site, candidate, entries, cityWall, fort, design.roll)
    if (!clearGround(candidate, streets, cityWall)) continue
    if (streets.length > 2048) throw new RangeError(`Too many streets in ${site.name} on seed ${site.seed}`)
    const width = 2 * (edge + approachMargin)
    return { width, height: width, edge, roads, connections, streets, plaza, keep: center, cityWall, fort, roll: design.roll, dry: land.dry }
  }
  throw new RangeError(`Insufficient dry ground for ${site.name} on seed ${site.seed}`)
}

export function settlementPlan(world: WorldSurface, site: WorldSite) {
  const { roll, dry, ...routes } = settlementRoutes(world, site)
  const { streets, edge, plaza, cityWall, fort } = routes
  const lots = settlementLots(site, streets, edge, plaza, cityWall, fort, roll, dry)
  return { ...routes, lots }
}
