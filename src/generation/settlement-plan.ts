import {
  annexDepth, belt, beltExtent, beltGates, cityGeometry, citySectionAt, citySections, cityWing, insideCity, isGrandMetropolis,
  keepCenter, sideStart, wardExtent, wardGate, wardSections, wardWidth,
} from '../city-wall.ts'
import { beltBank, settlementMoat } from '../city-moat.ts'
import { buildingCatalogs } from '../content/buildings.ts'
import { ground } from '../content/ground.ts'
import { materialAt, materialId } from '../content/materials.ts'
import { enclose, fortPoint, fortRadius, worldPoint, type CityWall } from '../fort.ts'
import { random } from '../random.ts'
import { tile, type Street } from '../terrain.ts'
import { projection, type Level, type Point } from '../world.ts'
import { resolveSettings } from './dimensions.ts'
import { levelRoll, materialHp, wallHits } from './level-recipe.ts'
import { approachMargin, defenseTier, districtBounds, metropolisSize } from './settlement-size.ts'
import { clipSettlementRoads, dryStreet, settlementEdge, type Approach } from './settlement-roads.ts'
import { wardStreets } from './city-wards.ts'
import { growth, growLots, openStreets } from './settlement-growth.ts'
import { mainAvenue, regimentAvenues, type Avenue } from './settlement-avenue.ts'
import { districtSquare, sanctumRadius, settlementSquares } from './settlement-squares.ts'
import { fortifiedSuburb } from './outwork.ts'
import { settlementLots } from './settlement-lots.ts'
import { worldCells } from './world-cells.ts'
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

function sideCoordinates(side: Side, origin: Point, p: Point) {
  const axes = fortPoint(origin, p.x, p.y, cityGeometry)
  const sign = side < 2 ? 1 : -1
  const u = sign * (axes.x - origin.x), v = sign * (axes.y - origin.y)
  return side % 2 ? { along: v, across: u } : { along: u, across: -v }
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
  const walled = site.kind === 'Village' ? !site.openingVillage && roll(8) === 0
    : site.kind === 'Town' ? roll(3) === 0 : site.kind === 'City' ? roll(5) !== 0 : scale !== 'farm'
  const catalog = !site.bank && !site.valley && walled && defenseTier(site) >= 3 ? buildingCatalogs[site.race].fortifications : undefined
  const edge = !site.wards && !catalog && scale !== 'farm' && scale !== 'village'
    ? site.footprint.radius + 132 : settlementEdge(districtBounds(site))
  return { roll, edge, catalog }
}

function survey(world: WorldSurface, site: WorldSite, { edge, catalog }: ReturnType<typeof layout>) {
  const { scale } = site.footprint
  const { radius } = site.footprint
  const height = (p: Point) => world.relief.elevation(site.x + p.x, site.y + p.y)
  const base = height(center)
  const grade = (p: Point) => Math.abs(height(p) - base)
  const sample = site.outworkReserve || site.landmark ? worldCells({ ...world, rockAt: world.originalRockAt }) : undefined
  function dry(p: Point, margin: number) {
    const x = site.x + p.x, y = site.y + p.y
    if (site.channel && world.bridgeAt(x, y) >= margin) return true
    if (site.valley && Math.abs(p.y) + margin > 175) return false
    const wet = world.water.wetness(x, y, height(p))
    if (wet >= (site.bank ? -margin - 14 : -20) || world.fire(x, y, world.relief.inferno(x, y), wet) >= -16
      || world.originalRockAt(x, y, margin + (site.cliff ? 14 : 0))) return false
    // Expanded suburbs can reach beyond the raised clearing. Check every
    // movement cell touched by the footprint, including its shore-facing corners.
    if (!sample || Math.hypot(p.x, p.y) + margin < dryReserve) return true
    const left = Math.floor((p.x - margin) / tile) * tile, top = Math.floor((p.y - margin) / tile) * tile
    const width = Math.ceil((p.x + margin) / tile) * tile - left
    const depth = Math.ceil((p.y + margin) / tile) * tile - top
    return sample(site.x + left, site.y + top, width, depth, ground.grass).every(cell => cell === ground.grass)
  }
  const slopes = sides.map(side => grade(radial(onSide(side, 1, 0), radius)))
  const gentlest = sides.toSorted((a, b) => slopes[a] - slopes[b])
  // The long wall follows the gentler axis. Its far corners leave room
  // for a tangential road inside the circular cut.
  const city = metropolisSize(world.relief.layout)
  const [long, short] = catalog
    ? { farm: [5, 3], village: [12, 10], town: [15, 13],
      city: site.kind === 'City' ? [18, 16] : [19, 15], citadel: [24, 23], metropolis: city.block }[scale]
    : { farm: [5, 3], village: [11, 9], town: [13, 11], city: [17, 15], citadel: [21, 19], metropolis: city.block }[scale]
  const aspect = scale === 'metropolis' ? random(site.seed ^ 71239)(city.aspects)
    : catalog && (scale === 'town' || scale === 'city') ? random(site.seed ^ 71239)(2) : 0
  const shape = growth(site)
  const narrow = catalog && (scale === 'town' || site.kind === 'City')
  const core = narrow && shape === 'outlying'
  const ribbon = narrow && shape === 'ribbon'
  const length = site.cliff ? 14 : core ? 11 : ribbon ? long + (scale === 'town' ? 2 : 3) : long + aspect
  const breadth = site.cliff ? 14 : core ? 10 : ribbon ? 10 : short - aspect
  const block = slopes[0] + slopes[2] < slopes[1] + slopes[3]
    ? { columns: breadth, rows: length } : { columns: length, rows: breadth }
  const wards = !!catalog && !core && !ribbon && (scale === 'city' || scale === 'citadel' || scale === 'metropolis')
  return { edge, block, grade, gentlest, dry, wards }
}

type Land = ReturnType<typeof survey>

function layeredBlock(block: Block) {
  return block.columns === 24 && block.rows === 24
}

// Reserve one broad frontage before placing gates. Moving a gate later would
// break the alignment of the avenue with its regional approach.
function frontage(site: WorldSite, block: Block) {
  const scale = site.footprint.scale
  if (Math.min(block.columns, block.rows) <= 10 || layeredBlock(block) || (scale !== 'city' && scale !== 'citadel')) return
  const roll = random(site.seed ^ 0x574e)
  if (scale === 'citadel' && Math.min(block.columns, block.rows) < 21 || !roll(4)) return
  const corner = roll(4)
  const length = corner % 2 ? 6 + roll(2) : scale === 'citadel' && roll(2) ? 9 : 6
  return { corner, length }
}

function entrances(site: WorldSite, { block, gentlest, grade, wards }: Land, approaches: Approach[]) {
  const front = wards && frontage(site, block)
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
  const minimum = { farm: 1, village: 1, town: 2, city: 3, citadel: 4, metropolis: 4 }[site.footprint.scale]
  for (const side of site.cliff ? [1, 2] as const : gentlest) {
    if (groups.size >= minimum) break
    if (!groups.has(side)) groups.set(side, [])
  }
  return [...groups].map(([side, roads]) => {
    const count = sideLength(block, side)
    const position = roads.length ? heading(block, roads[0]).position : 0
    const reserve = (i: number) => site.kind === 'Metropolis' ? 11 : site.cliff ? [9, 3, 4, 3][i] : front && front.corner === i ? front.length + 1 : layeredBlock(block) ? 5 : wards ? 3 : 1
    let slot = Math.max(reserve(side), Math.min(count - 1 - reserve((side + 1) % 4), Math.floor((position + 1) * count / 2)))
    if (layeredBlock(block) && side % 2 && Math.abs(slot + .5 - count / 2) < 2.5) {
      slot = slot < count / 2 ? Math.floor(count / 2) - 3 : Math.ceil(count / 2) + 2
    }
    const index = sectionStart(block, side) + slot
    const along = (slot + .5 - count / 2) * span
    const across = (side % 2 ? block.columns : block.rows) * span / 2
    return { side, roads, index, across, along }
  })
}

type Entrance = ReturnType<typeof entrances>[number]

function perimeter(site: WorldSite, { block, gentlest }: Land, entries: Entrance[]) {
  const shape = random(site.seed ^ 0x17975ac)
  const citadel = site.footprint.scale === 'citadel'
  const bastion = site.kind === 'Metropolis'
  const large = bastion || citadel || site.footprint.scale === 'city'
  const front = frontage(site, block)
  const recessed = large && (bastion || shape(3)) ? (shape(2) ? 1 : 3) : -1
  const cuts = site.cliff ? [6, 2, 3, 2] : sides.map(side => {
    // A ridge can force the whole citadel into a smaller clearing.
    // Keep every available parcel on these constrained sites.
    if (citadel && Math.min(block.columns, block.rows) < 21) return 0
    if (front?.corner === side) return front.length
    const previous = sides[(side + 3) % 4]
    const before = entries.find(e => e.side === previous)
    const after = entries.find(e => e.side === side)
    const room = Math.min(before ? sectionStart(block, previous) + sideLength(block, previous) - before.index - 2 : 6,
      after ? after.index - sectionStart(block, side) - 1 : 6)
    if (bastion) {
      if (side === recessed) return -(5 + shape(3))
      return side % 2 ? 2 + shape(4) : 3 * (1 + shape(3))
    }
    if (side === recessed && room >= 3) return -Math.min(room, layeredBlock(block) ? 4 : 3)
    if (!large && !shape(3)) return 0
    if (side % 2) return Math.min(room, Math.min(block.rows, block.columns) <= 10 ? 4 : 7, (large ? 2 : 1) + shape(large ? 4 : 3))
    return layeredBlock(block) && room >= 6 && shape(2) ? 6 : room >= 3 ? 3 : 0
  })
  if (large && cuts[1] === cuts[3] && cuts[1] > 1) cuts[shape(2) ? 1 : 3]--
  const growthSide = gentlest.find(side => sideLength(block, side) === Math.min(block.columns, block.rows))!
  const outline = {
    ...block, center, profile: 3 as const, ...(site.cliff && { cliff: true as const }), ...(cuts.some(Boolean) && { cuts }),
    ...(bastion && { bastion: true as const, winding: true as const, expansion: 1 + shape(255), growthSide }),
  }
  const slots = entries.map(e => {
    const start = sideStart(outline, e.side) - Math.abs(cuts[e.side])
    const offset = e.index - sectionStart(block, e.side)
    const wing = cityWing(outline, e.side)
    if (!wing) return start + offset
    const half = sideLength(block, e.side) / 2
    return start + wing.depth + Math.max(half + wing.from + 2, Math.min(half + wing.to - 3, offset))
  })
  return { outline, slots }
}

function defenses(site: WorldSite, land: Land, entries: Entrance[], { catalog, roll }: ReturnType<typeof layout>) {
  if (!catalog) return {}
  const { block } = land
  const { scale } = site.footprint
  const number = defenseTier(site)
  const { seed } = site
  const { wallHp, moat } = resolveSettings(number, levelRoll(seed, number))
  const rampart = catalog.rampart[0], gate = catalog.gate[0]
  const tier = scale === 'village' ? 1 : scale === 'town' ? 9 : number
  const { outline, slots: gates } = perimeter(site, land, entries)
  const bastion = scale === 'metropolis'
  const layered = bastion || layeredBlock(block)
  const split = !bastion && layered && random(seed ^ 0x823c2)(2) === 0
  const material = bastion ? materialId.stone : layered ? materialId.wood : materialAt(rampart.materialSchedule, tier)
  const hits = wallHits(number, wallHp)
  const maxHp = materialHp(hits, material)
  const ward = layered ? {
    split, material: materialId.stone, maxHp: materialHp(hits, materialId.stone),
    gates: entries.map(({ side, along }) => wardGate(split, side, along, outline.growthSide)),
  } : undefined
  if (ward && split) {
    const length = (block.columns - wardWidth) / 2
    ward.gates.push(wardSections + length - 4, wardSections + 2 * length - 4)
  }
  const posts = rampart.garrison && scale !== 'village' ? sides.map(side => sideStart(outline, side)) : []
  const cityWall: CityWall = {
    ...outline, ...(ward && { ward }), gates, posts, material, maxHp, gateMaxHp: Math.floor(.56 * maxHp),
    ...(posts.length && { garrison: rampart.garrison }),
  }
  if (bastion || site.kind === 'Outpost') {
    const interval = bastion ? 3 : 6
    const walls = citySections(cityWall)
    const doors = new Set(walls.filter(w => w.gate).map(w => w.index))
    for (const { index, gate, straight } of walls) {
      if ((bastion || !straight) && !gate && !posts.includes(index) && (!(index % interval) || doors.has(index - 1) || doors.has(index + 1))) posts.push(index)
    }
  }
  if (!bastion && scale !== 'citadel' && !(site.kind === 'Fortress' && wallHp)) return { cityWall }

  const offset = entries[0].side < 2 ? span : -span
  const fort: Level['fort'] = {
    ...enclose(keepCenter(cityWall), 0, offset, layered ? materialHp(hits, materialId.stone) : maxHp),
    ...(bastion ? { moat: 'tiered' } : moat && { moat: roll(2) ? 'full' : offset > 0 ? 'left' : 'right' }),
    garrison: rampart.garrison,
    buildingIds: { rampart: rampart.contentId, gate: gate.contentId },
    materials: { rampart: layered ? materialId.stone : material, gate: layered ? materialId.stone : materialAt(gate.materialSchedule, tier) },
  }
  return { cityWall, fort }
}

function streetPlan(site: WorldSite, land: Land, entries: Entrance[], cityWall: CityWall | undefined,
  fort: Level['fort'], roll: Roll) {
  const { edge, grade, wards } = land
  const keep = cityWall ? keepCenter(cityWall) : center
  const middle = cityWall?.bastion ? belt(cityWall) : undefined
  const moat = site.fortified && middle && fort ? settlementMoat(fort, keep, cityWall) : undefined
  const gates = cityWall?.bastion ? beltGates(cityWall) : []
  // Narrow the outer neighborhood where the moated wall approaches a corner.
  function laneDepth(side: Side) {
    if (!cityWall || !middle) return cityWall?.ward ? 126 : wards ? 101 : span
    const width = sideLength(cityWall, sides[(side + 1) % 4]) * span / 2
    const bank = beltExtent + sideCoordinates(side, center, middle.center).across + (cityWing(middle, side)?.depth ?? 0) * span
    const setback = cityWall.growthSide === side ? 144 : site.fortified ? 122 : 88
    return Math.min(118 + (site.seed >>> (side * 4) & 15), width - bank - setback)
  }
  const { scale } = site.footprint
  const rural = scale === 'farm' || scale === 'village'
  const fringe = random(site.seed ^ 0x7d09f2)
  const streets: Street[] = []
  const connections: { junction: Point, approaches: Approach[], gate?: number }[] = []
  function join(a: Point, b: Point, kind: Street['kind']) {
    if (a.x === b.x && a.y === b.y) return
    const radius = kind === 'lane' ? 6 : rural ? 8 : kind === 'main' ? mainRadius : 10
    const surface = kind === 'lane' ? 'trail' : rural ? 'dirt' : kind === 'main' ? 'paving' : 'gravel'
    streets.push({ a, b, radius, kind, surface })
  }

  const front = cityWall && frontage(site, land.block)
  function laneEnd(side: Side, sign: number) {
    const depth = laneDepth(side)
    const across = sideLength(land.block, sides[(side + 1) % 4]) * span / 2 - depth
    const extent = sideLength(land.block, side) * span / 2 - depth
    const corner = sign < 0 ? side : (side + 1) % 4
    if (cityWall?.bastion) {
      const cut = cityWall.cuts![corner]
      const setback = cut < 0 ? Math.abs(cut) * span : Math.max(0, cut * span - 2 * depth + 42)
      return onSide(side, across, sign * (extent - setback))
    }
    const inset = front?.corner === corner ? (front.length + 1) * span - 2 * depth : 0
    return onSide(side, across, sign * (extent - inset))
  }
  function atKeep(side: Side, across: number, along: number) {
    const p = onSide(side, across, along)
    return { x: p.x + keep.x, y: p.y + keep.y }
  }
  const ring = fort ? fort.moat ? 142 : 118 : rural || cityWall ? 76 : 84
  const corners = sides.map(side => atKeep(side, ring, -ring))
  const plazaSide = fort ? fort.gate.x > keep.x ? 1 : 2 : entries[0].side
  const plazaOffset = fort ? plazaSide === 1 ? span : -span : 0
  const plaza = atKeep(plazaSide, ring, plazaOffset)
  if (fort) {
    // Stay on the gate axis through the moat and into the attack courtyard.
    const door = atKeep(plazaSide, 76, plazaOffset)
    join(door, plaza, 'main')
  }
  const junctions = sides.map(() => [] as { along: number, point: Point }[])
  junctions[plazaSide].push({ along: plazaOffset, point: plaza })
  const suburbs = cityWall?.bastion ? entries.filter(e => !cityWing(cityWall, e.side)).slice(0, 2) : []
  const avenues: Avenue[] = []

  for (const [i, entry] of entries.entries()) {
    const { side, roads, along, across } = entry
    const depth = laneDepth(side)
    const kind = i ? 'secondary' : 'main'
    const avenue = along < 0 ? -90 : 90
    const inset = cityWall?.ward ? avenue : rural ? 0 : Math.min(ring - 24, Math.max(24 - ring, along))
    const inner = atKeep(side, ring, inset)
    junctions[side].push({ along: inset, point: inner })
    let start = inner
    const wing = cityWall && cityWing(cityWall, side)
    if (cityWall) {
      const gate = citySectionAt(cityWall, cityWall.gates[i])
      const entrance = sideCoordinates(side, center, gate).along
      const inside = onSide(side, across - depth, entrance)
      const boulevard = cityWall.bastion && site.fortified
      const crossings = [inside]
      let courtStreet: Street | undefined
      start = onSide(side, across + ((wing?.depth ?? 0) + 1) * span, entrance)
      if (cityWall.ward) {
        const annex = side === cityWall.growthSide
        const reach = wardExtent + (annex ? annexDepth * span : 0)
        const threshold = atKeep(side, reach, avenue)
        if (annex) {
          const market = atKeep(side, wardExtent + span, avenue)
          const stalls = atKeep(side, wardExtent + span, -avenue)
          join(inner, market, kind)
          streets.push(districtSquare(market, stalls, 42))
          join(market, threshold, kind)
        } else join(inner, threshold, kind)
        let turn = onSide(side, across - depth, avenue)
        if (middle) {
          const crossing = citySectionAt(middle, gates[side])
          const { along: exit, across: distance } = sideCoordinates(side, keep, crossing)
          const branch = random(site.seed ^ (0x4ab3 + side))
          const projection = cityWing(middle, side)
          const mouth = distance - (projection?.depth ?? 0) * span
          const mid = reach + (mouth - reach) * (.38 + branch(25) / 100)
          const square = atKeep(side, mid, avenue)
          const far = atKeep(side, mid, exit)
          join(threshold, square, kind)
          if ((side + 2) % 4 === cityWall.growthSide) streets.push(districtSquare(square, far, 30))
          else join(square, far, kind)
          const bridge = { x: crossing.x, y: crossing.y }
          if (projection && projection.depth >= 3) {
            const row = distance - 1.5 * span
            const cross = atKeep(side, row, exit)
            join(far, cross, kind)
            join(cross, bridge, kind)
            const offset = sideCoordinates(side, keep, middle.center).along
            for (const end of [projection.from + 1, projection.to - 1]) {
              join(cross, atKeep(side, row, offset + end * span), 'lane')
            }
          } else join(far, bridge, kind)
          const { along: approach, across: wall } = sideCoordinates(side, center, crossing)
          turn = onSide(side, across - depth, approach)
          if (annex && !(boulevard && site.giant)) {
            // The broad forecourt beyond the bridge has space for a drill yard and barracks.
            const aisle = wall + Math.max(132, (across - depth - wall) * .68)
            const yard = onSide(side, aisle, approach)
            const end = onSide(side, aisle, Math.sign(avenue) * (165 + branch(90)))
            join(bridge, yard, kind)
            join(yard, turn, kind)
            courtStreet = districtSquare(yard, end, 64)
            streets.push(courtStreet)
            join(yard, onSide(side, aisle, -Math.sign(avenue) * (310 + branch(110))), 'lane')
            join(end, onSide(side, aisle, Math.sign(avenue) * (325 + branch(105))), 'lane')
          } else if (annex || isGrandMetropolis(cityWall) && (side + 2) % 4 === cityWall.growthSide) {
            const aisle = (wall + beltBank + across) / 2
            const court = onSide(side, aisle, approach)
            const end = onSide(side, aisle, approach - Math.sign(approach) * 114)
            join(bridge, court, kind)
            courtStreet = districtSquare(court, end, sanctumRadius)
            streets.push(courtStreet)
            join(court, turn, kind)
          } else join(bridge, turn, kind)
          for (const flank of [-1, 1]) {
            if (!branch(4) && !site.giant) continue
            const length = 200 + branch(86)
            const corner = atKeep(side, mid, flank * length)
            if (!insideCity(middle, corner.x, corner.y, 10)) continue
            const junction = flank * avenue > 0 ? square : far
            if (site.giant && flank * avenue > 0 && insideCity(middle, corner.x, corner.y, 36)) {
              streets.push(districtSquare(junction, corner, 24))
            } else join(junction, corner, 'lane')
            if (branch(2)) {
              const bend = atKeep(side, mid + 46, flank * (length + 60))
              if (insideCity(middle, bend.x, bend.y, 10)) join(corner, bend, 'lane')
            }
          }
        } else join(threshold, turn, kind)
        if (boulevard) crossings.push(turn)
        else join(turn, inside, kind)
      } else join(inner, inside, kind)
      if (wing) {
        let last = inside
        const count = Math.floor(wing.depth / 4)
        const rows = boulevard ? Array.from({ length: count }, (_, i) => (i + .5) * wing.depth / count)
          : wing.step && wing.depth >= 12 ? [1.5, wing.step - 2, wing.depth - 2]
          : wing.depth >= 7 ? [1.5, wing.depth - 2] : [wing.depth / 2]
        for (const row of rows) {
          const aisle = across + row * span
          const court = onSide(side, aisle, entrance)
          join(last, court, kind)
          const drill = boulevard && site.giant && row === rows[0]
          const wide = wing.step && row < wing.step - (drill ? 2 : 0)
          const ends = wide ? [wing.left + 1, wing.right - 1] : [wing.from + 1, wing.to - 1]
          // Use the longer arm of the cross street as the heart of a gate district.
          const longer = Math.abs(ends[0] * span - entrance) > Math.abs(ends[1] * span - entrance) ? 0 : 1
          for (const [j, end] of ends.entries()) {
            const point = onSide(side, aisle, end * span)
            if (j === longer && drill) {
              const reach = entrance + Math.sign(end * span - entrance) * Math.min(290, Math.abs(end * span - entrance) * .68)
              const corner = onSide(side, aisle, reach)
              streets.push(districtSquare(court, corner, 56))
              join(corner, point, 'lane')
            } else if (j === longer && (boulevard ? row === rows.at(-1) : row === wing.depth - 2)) {
              const reach = entrance + (end * span - entrance) * .66
              const corner = onSide(side, aisle, reach)
              streets.push(districtSquare(court, corner, side === cityWall.growthSide ? 46 : 32))
              join(corner, point, 'secondary')
            } else join(court, point, 'secondary')
          }
          last = court
        }
        join(last, { x: gate.x, y: gate.y }, kind)
      } else join(inside, { x: gate.x, y: gate.y }, kind)
      join({ x: gate.x, y: gate.y }, start, kind)
      if (boulevard) {
        const path = { a: laneEnd(side, -1), b: laneEnd(side, 1), crossings, court: courtStreet }
        if (site.regiments) avenues.push(path)
        else streets.push(...mainAvenue(cityWall, path, site.giant && !wing ? 205 + site.seed % 86 : 0, moat))
      } else if (wards) {
        const extent = sideLength(land.block, side) * span / 2 - depth
        for (const sign of [-1, 1]) {
          const end = laneEnd(side, sign)
          join(inside, end, 'lane')
          // Give archers a path up to the north post.
          if (sign < 0 && side === 0 && !cityWall.cuts?.[0]) join(end, onSide(side, across - 56, -extent - depth + 56), 'lane')
        }
      }
    }
    if (cityWall && wing) {
      connections.push({ junction: start, approaches: roads, gate: cityWall.gates[i] })
      if (!roads.length) join(start, radial(start, edge - 12), kind)
      for (const road of roads) {
        const far = heading(land.block, road).position > 0 ? wing.to + .75 : wing.from - .75
        const bend = onSide(side, across + (wing.depth + .75) * span, far * span)
        join(start, bend, kind)
        join(bend, { x: road.x, y: road.y }, kind)
      }
      continue
    }
    const direction = roads[0] ?? onSide(side, 1, 0)
    // Keep every segment of this fan in the same exterior half-plane,
    // including tangential roads skimming a corner.
    const outside = (p: Point, distance: number) => {
      if (!cityWall) return radial(p, distance)
      const axes = fortPoint(center, p.x, p.y, cityGeometry)
      const normal = Math.abs(side % 2 ? axes.x : axes.y)
      // A straight module uses a world-aligned footprint at the corner.
      const margin = cityWall.cuts ? 30 : roadClearance
      const minimum = (across + margin) * Math.hypot(p.x, p.y) / normal
      return radial(p, Math.min(edge, Math.max(distance, minimum)))
    }
    // Keep room for houses on both sides of the lanes at a capital's fringe.
    const fringeHousing = site.regiments && site.giant && suburbs.includes(entry)
    const fork = outside(direction, edge - (fringeHousing ? 172 : rural ? 48 : 84))
    connections.push({ junction: fork, approaches: roads, ...(cityWall && { gate: cityWall.gates[i] }) })
    join(start, fork, kind)
    if (!roads.length) join(fork, radial(direction, edge - 12), kind)
    for (const [j, road] of roads.entries()) {
      join(fork, { x: road.x, y: road.y }, j ? 'secondary' : kind)
    }
    if (scale === 'farm') continue
    if (cityWall?.bastion) {
      if (!suburbs.includes(entry)) continue
      // Leave the projecting gate districts with an open field of fire.
      const busy = entry === suburbs[0]
      const position = heading(land.block, direction).position
      const sign = Math.abs(position) > .2 ? -Math.sign(position) : fringe(2) ? 1 : -1
      const half = sideLength(land.block, side) * span / 2
      const lane = (part: number, inset: number) => outside(onSide(side, across, half * part), edge - inset)
      const reach = position + sign * ((busy ? .29 : .13) + fringe(16) / 100)
      const turn = position + (reach - position) * (.32 + fringe(31) / 100)
      const bend = lane(turn, 235 + fringe(120))
      const end = lane(reach, 170 + fringe(135))
      join(fork, bend, 'lane')
      join(bend, end, 'lane')
      if (busy || fringe(2)) join(bend, lane(turn + sign * .07, (fringeHousing ? 132 : 44) + fringe(38)), 'lane')
      if (Math.abs(position) < .53 && (busy || fringe(2))) {
        join(fork, lane(position - sign * (.18 + fringe(19) / 100), 142 + fringe(89)), 'lane')
      }
      continue
    }
    for (const sign of [-1, 1]) {
      if (wards && i && scale === 'city' && (roads.length ? sign < 0 : !fort)) continue
      if (rural && !cityWall && (sign < 0 || roads.length > 1)) continue
      const length = Math.min(edge - 48, Math.hypot(fork.x, fork.y))
      const half = sideLength(land.block, side) * span / 2
      const wing = (part: number) => outside(onSide(side, across, sign * half * part), length)
      const near = wing(.47), far = wing(.86)
      const wandering = site.seed % 2 && !wards && fringe(3)
      const end = wandering ? wing(.55 + fringe(43) / 100) : grade(far) > grade(near) + 50 || rural ? near : far
      if (site.cliff && end.y < -48) continue
      if (Math.hypot(end.x - fork.x, end.y - fork.y) < 52) continue
      const t = wandering ? .26 + fringe(48) / 100 : .5
      const bend = outside({ x: fork.x * (1 - t) + end.x * t, y: fork.y * (1 - t) + end.y * t },
        length - roll(20) - (wandering ? fringe(46) : 0))
      join(fork, bend, 'lane')
      join(bend, end, 'lane')
    }
  }

  if (wards && entries.length < 4) {
    const side = sides.find(s => !entries.some(e => e.side === s))!
    join(laneEnd(side, -1), laneEnd(side, 1), 'lane')
  }
  if (front) join(laneEnd(sides[(front.corner + 3) % 4], 1), laneEnd(sides[front.corner], -1), 'lane')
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
  if (avenues.length && cityWall && moat) {
    streets.push(...regimentAvenues(cityWall, avenues, streets, site.giant ? 7 : 2 + site.seed % 3, moat))
  }
  return { streets: settlementSquares(site, streets, cityWall, fort), plaza, connections }
}

// Smaller sites with local rivers or cliffs reserve their own clear routes.
const dryReserve = 444
function clearGround(land: Land, streets: Street[], city: CityWall | undefined) {
  if (land.edge <= dryReserve) return true
  const clear = (p: Point, margin: number) => p.x ** 2 + p.y ** 2 <= dryReserve ** 2 || land.dry(p, margin)
  if (city && citySections(city).some(section => !clear(section, 24))) return false
  return streets.every(s => dryStreet(s, clear))
}

export { settlementEdge }

export function settlementRoutes(world: WorldSurface, site: WorldSite) {
  if (!site.id && !site.town) throw new RangeError('The opening raid has its own clearing')
  const initial = layout(site)
  const land = survey(world, site, initial)
  const { columns, rows } = land.block
  const reach = 2 * (land.edge + approachMargin)
  const nearby = world.nearbyRoads(site.x, site.y, reach, reach)
  const maxInset = site.kind === 'Metropolis' ? 0 : Math.max(0, Math.ceil((land.edge - dryReserve) / (2 * tile)))
  for (let inset = 0; inset <= maxInset; inset++) {
    const edge = land.edge - inset * 2 * tile
    const shrink = Math.max(0, inset - (site.outworkReserve ?? 0) / (2 * tile))
    const block = { columns: columns - shrink, rows: rows - shrink }
    // Align the district dividers with seams in both the inner and outer wall.
    if (!shrink && block.columns === 24) block.rows = 24
    const candidate = { ...land, edge, block }
    const design = inset ? layout(site) : initial
    const { roads, approaches } = clipSettlementRoads(site, edge, nearby)
    const entries = entrances(site, candidate, approaches)
    const { cityWall, fort } = defenses(site, candidate, entries, design)
    const { streets, plaza, connections } = !cityWall && growth(site) !== 'compact'
      ? openStreets(site, edge, entries.flatMap(e => e.roads))
      : streetPlan(site, candidate, entries, cityWall, fort, design.roll)
    const expanded = wardStreets(site, streets, cityWall, edge)
    if (!clearGround(candidate, expanded, cityWall)) continue
    const suburb = cityWall && (!site.wards || site.landmark || site.col === -2) && fortifiedSuburb(site, cityWall, expanded, edge, land.dry)
    // Fortified cities test each new yard and street as it is attached.
    const district = suburb && (site.fortified && cityWall?.bastion || clearGround(candidate, suburb.streets, suburb.cityWall))
      ? suburb : { cityWall, streets: expanded }
    if (district.streets.length > 2048) throw new RangeError(`Too many streets in ${site.name} on seed ${site.seed}`)
    const width = 2 * (edge + approachMargin)
    return { width, height: width, edge, roads, connections, ...district, plaza, keep: cityWall ? keepCenter(cityWall) : center, fort, roll: design.roll, dry: land.dry }
  }
  throw new RangeError(`Insufficient dry ground for ${site.name} on seed ${site.seed}`)
}

export function settlementPlan(world: WorldSurface, site: WorldSite) {
  const { roll, dry, ...routes } = settlementRoutes(world, site)
  const { streets, edge, plaza, cityWall, fort } = routes
  const { layout } = world.relief
  const { lots, bends } = settlementLots(site, streets, edge, plaza, cityWall, fort, roll, dry, routes.keep, layout)
  if (site.starterVillage) {
    const distance = (p: Point) => Math.hypot(p.x - routes.keep.x, (p.y - routes.keep.y) * projection)
    const mill = lots.filter(p => !p.trade).sort((a, b) => distance(b) - distance(a))[0]
    if (!mill) throw new RangeError(`No windmill lot in ${site.name} on seed ${site.seed}`)
    return { ...routes, layout, bends, lots: [mill] }
  }
  const ordered = growLots(site, lots, streets, edge, bends.length ? edge : 0)
  if (site.wards?.length || site.regiments && site.giant) {
    // Reserve frontage along each suburban lane before filling from the squares outward.
    const frontages = site.regiments && site.giant ? new Set<number>() : undefined
    const rank = new Map(ordered.map(p => {
      if (p.drill) return [p, -2]
      const { a, kind } = streets[p.street]
      let first = false
      if (frontages && p.suburb && kind === 'lane') {
        const key = p.street + streets.length * Math.floor(Math.hypot(p.frontage.x - a.x, p.frontage.y - a.y) / 112)
        first = !frontages.has(key)
        frontages.add(key)
      }
      if (p.battery || p.trade || p.radius > 25 || p.farmLane) return [p, -1]
      if (first || site.giant && !p.suburb) return [p, 0]
      let nearest = Infinity
      for (const w of site.wards ?? []) {
        const d = Math.hypot(site.x + p.x - w.x, site.y + p.y - w.y)
        if (d < w.radius) nearest = Math.min(nearest, d / w.radius)
      }
      return [p, Number.isFinite(nearest) ? nearest : 1]
    }))
    ordered.sort((a, b) => rank.get(a)! - rank.get(b)!)
  }
  if (layout >= 11 && cityWall && !cityWall.bastion) ordered.sort((a, b) => Number(!!b.battery) - Number(!!a.battery))
  if (cityWall?.outwork) {
    const firstYard = streets.length - 1 - (cityWall.additionalOutworks?.length ?? 0)
    ordered.sort((a, b) => Number(b.street >= firstYard) - Number(a.street >= firstYard))
  }
  return { ...routes, layout, bends, lots: ordered }
}
