import { settlementMoat } from '../city-moat.ts'
import type { CivilianSite } from '../content/building-art.ts'
import { growth } from './settlement-growth.ts'
import { squareKind, squarePoint } from './settlement-squares.ts'
import { mix } from './campaign-base.ts'
import { citySections, crossesCityWall, insideCity } from '../city-wall.ts'
import { baseDamage } from '../content/creatures.ts'
import { materialAt, materialId } from '../content/materials.ts'
import { buildingCatalogs, recruitAt, type OutpostSpec } from '../content/buildings.ts'
import { extent, protectedGround, fortGeometry, outerBank, outworks, overlaps, overlapsWater } from '../fort.ts'
import { inSupportRange } from '../simulation/support-rules.ts'
import type { random } from '../random.ts'
import { distanceToSegmentSquared, tile } from '../terrain.ts'
import { producerDoor, projection, radius, siteSpec, type GuardHome, type Level, type Point, type Tower } from '../world.ts'
import { materialHp, settle } from './level-recipe.ts'
import type { WorldSite } from './world-network.ts'
import type { SettlementLot } from './settlement-lots.ts'
import type { settlementPlan } from './settlement-plan.ts'
import { postRadius, recruitPost, strongholdPost } from './recruits.ts'
import { clearQuarterPath, quarterTrades } from './quarters.ts'
import { segmentIndex, type Segment } from './world-grid.ts'

const grid = 16
// Two ranks of attackers fit between any building and its neighbors.
const ranks = 6 * radius

// A tall building right in front would hide the one behind it.
function hides(front: Point, height: number, back: Point, width: number): boolean {
  const drop = (front.y - back.y) * projection
  return drop > 0 && drop < height - 10 && Math.abs(front.x - back.x) < width
}

function fits(level: Level, p: Point, { radius: size, height: roof }: { radius: number, height: number }): boolean {
  const { width, height, buildings, towers, guards, fort } = level
  // Corners belong to the landscape. Keep to the middle of the map and its cross lanes.
  if (Math.abs(p.x) > width / 2 - 130 || Math.abs(p.y) > height / 2 - 100) return false
  if (Math.abs(p.x) > width / 2 - 270 && Math.abs(p.y) > height / 2 - 230) return false
  if ([...buildings, ...towers].some((site, i) => {
    const spec = siteSpec(level, i)
    const width = 0.6 * (spec.radius + size)
    return Math.hypot(site.x - p.x, site.y - p.y) < spec.radius + size + ranks + 2 * radius
      || hides(p, roof, site, width) || hides(site, spec.height, p, width)
  })) return false
  for (const guard of guards) {
    const { x, y, reserveFor } = guard
    const space = postRadius(guard.creature) + size + ranks
    if (Math.hypot(x - p.x, y - p.y) < space) return false
    if (reserveFor !== undefined && distanceToSegmentSquared(p, producerDoor(level, reserveFor, postRadius(guard.creature)), guard)
      < space ** 2) return false
  }
  if (!fort) return true
  if (protectedGround(level, p.x, p.y, size + ranks)) return false
  const moat = settlementMoat(fort, buildings[fort.keep], level.cityWall)
  if (fort.walls.some(w => overlaps(w, p.x, p.y, size + ranks, fortGeometry(fort))) || (moat && overlapsWater(moat, p.x, p.y, size + ranks))) return false
  // Leave the road to the gate open.
  return Math.abs(p.x - fort.gate.x) > size + 2 * ranks || p.y < fort.gate.y || p.y > fort.gate.y + 200
}

export function hasSupportTarget(level: Level, source: Point, spec: OutpostSpec): boolean {
  const { support } = spec
  if (!support) return true
  const inRange = (point: Point) => inSupportRange(source, point, support.range)
  if (support.kind === 'repair') return level.buildings.some(inRange) || level.towers.some(inRange)
  return level.guards.some(guard => guard.reserveFor === undefined && inRange(guard))
}

function placements(level: Level, spec: OutpostSpec, host: Point, reach: number) {
  const { width, height, towers, guards } = level
  const producing = recruitAt(spec, level.number, level.race) !== undefined
  const preferred: { tower: Tower, reserve: GuardHome | undefined }[] = []
  const alternatives: typeof preferred = []
  for (let y = -Math.floor(height / 2 / grid) * grid; y < height / 2; y += grid) {
    for (let x = -Math.floor(width / 2 / grid) * grid; x < width / 2; x += grid) {
      if (spec.guardBuffer === undefined && Math.hypot(host.x - x, host.y - y) > reach + 50) continue
      const tower = { x, y, buildingId: spec.contentId, maxHp: spec.maxHp }
      if (!fits(level, tower, spec)) continue
      const reserve = producing ? recruitPost(level, tower, towers.length) : undefined
      if (producing && !reserve) continue
      if (!hasSupportTarget(level, tower, spec)) continue
      const { support, guardBuffer } = spec
      const nearby = !support || !guardBuffer || guards.some(g => g.reserveFor === undefined
        && inSupportRange(tower, g, support.range - guardBuffer))
      const spots = nearby ? preferred : alternatives
      spots.push({ tower, reserve })
    }
  }
  return preferred.length ? preferred : alternatives
}

export function outskirts(level: Level, sites: readonly (readonly OutpostSpec[])[], start: number, roll: ReturnType<typeof random>) {
  const { buildings, fort } = level
  const towers = [...level.towers]
  const guards = [...level.guards]
  const map = { ...level, towers, guards }
  for (const [n, choices] of sites.entries()) {
    const host = buildings[(start + n) % buildings.length]
    const reach = fort && host === buildings[fort.keep] ? (fort.moat ? outerBank : extent) + 90 : 180
    for (const spec of choices) {
      const spots = placements(map, spec, host, reach)
      if (!spots.length) continue
      const { tower, reserve } = spots[roll(spots.length)]
      towers.push(tower)
      if (reserve) guards.push(reserve)
      break
    }
  }
  return { towers, guards }
}

export function streetPosts(plan: ReturnType<typeof settlementPlan>,
  defenders: readonly Pick<GuardHome, 'creature' | 'tuning'>[], level: Level): GuardHome[] {
  const { streets, plaza, fort, cityWall, keep } = plan
  const homes: GuardHome[] = []
  const portal = strongholdPost(level, 0)
  const door = portal && producerDoor(level, portal.reserveFor, postRadius(portal.creature))
  const walls = cityWall ? citySections(cityWall) : []
  const moat = fort && settlementMoat(fort, keep, cityWall)
  const sanctums = cityWall?.bastion ? streets.filter(s => squareKind(s) === 'sanctum') : []
  const drillPosts = plan.layout >= 12 && cityWall?.bastion ? plan.lots.flatMap(l => l.drill ? [l.drill] : []) : []
  const reserved = plan.layout >= 12 ? sanctums.concat(streets.filter(s => squareKind(s) === 'parade')) : sanctums
  const yards = outworks(cityWall)
  const paired = plan.layout === 10 && defenders[1]?.creature.art === 'legendary'
  const candidates = [plaza, ...streets.flatMap(({ a, b }) => {
    const steps = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 16)
    return Array.from({ length: steps }, (_, i) => ({ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }))
  })]
  for (const defender of defenders) {
    if (sanctums.length && defender.creature.art === 'legendary') {
      const sanctum = sanctums[paired ? 0 : homes.length]
      if (!sanctum) throw new RangeError(`Missing guardian square for seed ${level.seed}`)
      const flank = paired ? (homes.length ? 40 : -40) : 0
      const patrol: GuardHome['patrol'] = paired
        ? [squarePoint(sanctum, 0, flank), squarePoint(sanctum, 1, flank)] : [sanctum.a, sanctum.b]
      homes.push({ ...defender, ...squarePoint(sanctum, .5, flank), patrol })
      continue
    }
    const size = postRadius(defender.creature)
    const p = candidates.find(p => (!cityWall?.bastion || insideCity(cityWall, p.x, p.y, size))
      && drillPosts.every(post => distanceToSegmentSquared(p, post.door, post.home) >= (post.size + size + 8) ** 2)
      && reserved.every(s => distanceToSegmentSquared(p, s.a, s.b) >= (s.radius + size) ** 2)
      && !yards.some(yard => insideCity(yard, p.x, p.y, 0))
      && (!cityWall?.cliff || p.y > -72) && Math.hypot(p.x - keep.x, p.y - keep.y) >= 43 + size + 4
      && (!fort || Math.hypot(p.x - fort.gate.x, p.y - fort.gate.y) > 85)
      && !(portal && door && distanceToSegmentSquared(p, door, portal) < (postRadius(portal.creature) + size + 8) ** 2)
      && !homes.some(home => Math.hypot(p.x - home.x, p.y - home.y) < Math.max(36, size + postRadius(home.creature) + 8))
      && !plan.lots.some(lot => Math.hypot(p.x - lot.x, p.y - lot.y) < lot.radius + size + 2)
      && !crossesCityWall(walls, p, p, size + 6)
      && !fort?.walls.some(w => overlaps(w, p.x, p.y, size + 6, fortGeometry(fort)))
      && !(moat && overlapsWater(moat, p.x, p.y, size + 6)))
    if (!p) throw new RangeError('No clear defender post on a settlement street')
    homes.push({ ...p, ...defender })
    if (cityWall?.bastion) candidates.push(...candidates.splice(0, Math.floor(candidates.length / defenders.length)))
  }
  return homes
}

// Saved battles rebuild lots by seed, so combat balance must not move towers.
const gateDistance = { watchtower: 185, bombard: 196 }

// Prefer uncovered thresholds.
function defendGates(lots: SettlementLot[], gates: readonly Point[], towers: Tower[], spec: OutpostSpec) {
  const range = spec.bombard ? gateDistance.bombard : gateDistance.watchtower
  const batteries = towers.filter(t => t.buildingId === spec.contentId)
  const covers = (p: Point, gate: Point) => {
    const gap = Math.hypot(p.x - gate.x, p.y - gate.y)
    return gap <= range
  }
  const weights = gates.map(gate => 1 / (1 + batteries.filter(t => covers(t, gate)).length) ** 2)
  const priority = new Map(lots.map(lot => {
    const coverage = gates.reduce((sum, gate, i) => sum + (covers(lot, gate) ? weights[i] : 0), 0)
    const separation = batteries.reduce((gap, t) => Math.min(gap, Math.hypot(t.x - lot.x, t.y - lot.y)), range)
    return [lot, coverage + .2 * separation / range - Number(lot.suburb)]
  }))
  lots.sort((a, b) => Number(!!b.battery) - Number(!!a.battery) || priority.get(b)! - priority.get(a)! || a.radius - b.radius)
}

export function populateLots(level: Level, lots: readonly SettlementLot[], choices: readonly OutpostSpec[], tier: number,
  site: WorldSite, { plaza, streets, bends, layout }: ReturnType<typeof settlementPlan>) {
  const { race, number, cityWall } = level
  const { strongholds, outposts } = buildingCatalogs[race]
  const walls = cityWall ? citySections(cityWall) : []
  const gates: Point[] = walls.filter(w => w.gate)
  const squares = streets.filter(s => squareKind(s))
  if (level.fort) gates.push(level.fort.gate, plaza)
  const buildings = [...level.buildings]
  const guards = [...level.guards]
  const towers: Tower[] = []
  const reserveTicks: number[] = []
  const map = { ...level, buildings, towers, guards, reserveTicks }
  const available = new Set(lots)
  const drills = site.regiments ? squares.filter(s => squareKind(s) === 'parade') : []
  const regiments = site.giant && drills.length ? lots.flatMap(lot => lot.drill ? [{ lot, spec: lot.drill.spec }] : []) : []
  const { bank, cliff } = site
  function clearPost(p: Point, size: number) {
    if (drills.some(s => distanceToSegmentSquared(p, s.a, s.b) < (s.radius + size) ** 2)) return false
    if (cliff && p.y < -76 + size || site.valley && Math.abs(p.y) > 174 - size) return false
    return !bank || Math.abs(p.x * bank.normal.x + p.y * bank.normal.y - bank.offset) > 46 + size * Math.SQRT2
  }
  const yards = lots.some(p => p.yard)
  // Place the complete roster first. Count existing producers toward the city's budget.
  let ordered = choices
  if (regiments.length) {
    const optional = [...choices]
    for (const { spec } of regiments) {
      const index = optional.indexOf(spec)
      if (index >= 0) optional.splice(index, 1)
    }
    ordered = [...regiments.map(r => r.spec), ...optional]
  }
  for (const [i, spec] of ordered.entries()) {
    const drill = regiments[i]?.lot
    const material = materialAt(spec.materialSchedule, tier)
    const producing = recruitAt(spec, number, race) !== undefined
    // A reserved tower has no recruit exit. Skip scanning and ranking the entire city for its spot.
    const battery = layout >= 11 && (spec.art === 'watchtower' || spec.art === 'bombard')
      ? lots.find(p => p.battery === spec.art && p.radius >= spec.radius && available.has(p)) : undefined
    const candidates = drill ? [drill] : battery ? [battery] : [...available].filter(lot =>
      !lot.trade && (!lot.battery || lot.battery === spec.art) && lot.radius >= spec.radius)
    const district = spec.art === 'barracks' || spec.art === 'stables' || spec.art === 'menagerie' ? 'parade'
      : cityWall?.winding && spec.art === 'hospital' ? 'civic' : cityWall?.winding && spec.art === 'workshop' ? 'market' : undefined
    const grounds = squares.filter(s => squareKind(s) === district)
    const landmark = site.landmark
    const pen = race === 'demons' && (spec.art === 'stables' || spec.art === 'aviary') && layout >= 10
      ? towers.find(t => t.buildingId === outposts.menagerie?.[0].contentId) : undefined
    if (pen) {
      const gap = (p: Point) => (p.x - pen.x) ** 2 + (p.y - pen.y) ** 2
      candidates.sort((a, b) => gap(a) - gap(b))
    } else if (landmark?.kind === 'lava' && spec.art === 'workshop') {
      const gap = (p: Point) => (p.x + site.x - landmark.x) ** 2 + (p.y + site.y - landmark.y) ** 2
      candidates.sort((a, b) => gap(a) - gap(b))
    } else if (grounds.length) {
      const gap = (p: Point) => Math.min(...grounds.map(({ a, b }) => distanceToSegmentSquared(p, a, b)))
      candidates.sort((a, b) => gap(a) - gap(b))
    } else if (!battery && (cityWall?.bastion || site.kind === 'Outpost') && (spec.bombard || spec.countsAs === 'watchtower' && spec.garrison)) {
      defendGates(candidates, gates, towers, spec)
    } else if (spec.countsAs === 'watchtower' && (growth(site) === 'outlying' || bank?.crossing)) {
      const vantage = (p: Point) => bank ? p.x * bank.normal.x + p.y * bank.normal.y : p.x ** 2 + p.y ** 2
      candidates.sort((a, b) => vantage(b) - vantage(a))
    } else if (!battery && bends.length && spec.art === 'watchtower' && spec.garrison) {
      const priorities = new Map(candidates.map(lot => {
        const d = (p: Point) => Math.hypot(p.x - lot.x, p.y - lot.y)
        const corner = bends.reduce((gap, p) => Math.min(gap, d(p)), 180)
        const separation = towers.reduce((gap, t) => t.buildingId === spec.contentId ? Math.min(gap, d(t)) : gap, 180)
        const approach = gates.some(g => d(g) <= gateDistance.watchtower)
        return [lot, (lot.suburb ? 200 : 0) + corner - separation * .4 - (approach ? 36 : 0)]
      }))
      candidates.sort((a, b) => priorities.get(a)! - priorities.get(b)!)
    } else if (spec.plot) candidates.sort((a, b) => Number(!!b.farmLane) - Number(!!a.farmLane)
      || Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y))
    else candidates.sort((a, b) => Number(a.suburb) - Number(b.suburb) || a.radius - b.radius)
    if (!drill && (cityWall?.outwork || layout >= 11)) candidates.sort((a, b) => Number(!!b.battery) - Number(!!a.battery))
    if (yards) {
      const priority = (lot: SettlementLot) => lot.yard === spec.contentId ? 1 : lot.yard ? -1 : 0
      candidates.sort((a, b) => priority(b) - priority(a))
    }
    for (const lot of candidates) {
      const { x, y } = lot
      const tower = { x, y, buildingId: spec.contentId, material, garrison: spec.garrison,
        maxHp: materialHp(spec.maxHp / baseDamage, material) }
      // Check future neighbors too. A vacant parcel can still become a house after this placement.
      const reserve = producing ? recruitPost(map, tower, towers.length, (exit, home, size) =>
        clearPost(exit, size) && clearPost(home, size) && clearQuarterPath(site, exit, home, size + 2 * tile)
        && !crossesCityWall(walls, exit, home, size + 2)
        && !lots.some(other => other !== lot && distanceToSegmentSquared(other, exit, home) < (other.radius + size + 4) ** 2)
        && !guards.some(g => g.reserveFor !== undefined && distanceToSegmentSquared(
          producerDoor(map, g.reserveFor, postRadius(g.creature)), exit, home) < (postRadius(g.creature) + size + 4) ** 2)
      ) : undefined
      if (drill && !reserve) throw new RangeError(`Blocked exit for ${spec.name} on seed ${site.seed}`)
      if (producing && !reserve) continue
      if (!hasSupportTarget(map, tower, spec)) continue
      if (reserve) guards.push(reserve)
      towers.push(tower)
      reserveTicks.push(reserve ? spec.recruit!.ticks : 0)
      available.delete(lot)
      break
    }
  }

  const landmark = [...available].find(lot => !lot.suburb && lot.radius >= strongholds.manor[0].radius)
  if (landmark && number >= 5) {
    const abbey = strongholds.abbey[0]
    const spec = abbey && landmark.radius >= abbey.radius && site.seed % 2 ? abbey : strongholds.manor[0]
    buildings.push(settle({ ...landmark, hits: 240 }, spec, tier, level, [spec]))
    available.delete(landmark)
    if (layout >= 10 && cityWall?.bastion) {
      const other = spec === abbey ? strongholds.manor[0] : abbey
      const lot = other && [...available].find(p => !p.suburb && p.radius >= other.radius
        && (p.x - landmark.x) ** 2 + (p.y - landmark.y) ** 2 > 440 ** 2)
      if (lot) {
        buildings.push(settle({ ...lot, hits: 240 }, other, tier, level, [other]))
        available.delete(lot)
      }
    }
  }

  // Only the difficulty budget buys garrisons and recruits. Every other home is still an objective.
  const house = outposts.house?.[0]
  if (!house) throw new RangeError(`Missing residential building for ${race}`)
  const hut = strongholds.hut[0]
  const homes = Math.max(0, Math.round((lots.length + 1) * .59) - towers.filter(t => t.buildingId === house.contentId).length)
  const parcels = [...available]
  const total = Math.max(0, parcels.length - homes)
  const trades = layout >= 10 && lots.length >= 15 ? quarterTrades(map, parcels, walls, site, total) : undefined
  const civilian = civilianLots(map, parcels, total, trades)
  for (const lot of available) {
    const { x, y } = lot
    const trade = civilian.get(lot)
    if (trade) {
      towers.push({ x, y, buildingId: trade.contentId, material: materialId.wood, maxHp: trade.maxHp })
      reserveTicks.push(0)
    } else if (lot.radius >= hut.radius) {
      const building = settle({ x, y, hits: 140 }, hut, tier, level, [hut])
      buildings.push({ ...building, garrison: undefined })
    } else {
      if (house.radius > lot.radius) throw new RangeError(`House exceeds lot radius in district ${level.seed}`)
      const material = materialAt(house.materialSchedule, tier)
      towers.push({ x, y, buildingId: house.contentId, material, maxHp: materialHp(50, material), garrison: undefined })
      reserveTicks.push(0)
    }
  }
  return map
}

function civilianLots(level: Level, lots: SettlementLot[], total: number, trades: Map<SettlementLot, CivilianSite> | undefined) {
  const designs = buildingCatalogs[level.race].civilian
  const keep = level.buildings[0]
  const mill = level.towers.find(t => t.buildingId === buildingCatalogs[level.race].outposts.mill?.[0].contentId)
  const chosen = new Map<SettlementLot, OutpostSpec>()
  const nearby = segmentIndex<Segment & { spec: OutpostSpec }>([], 125, 125)
  function assign(lot: SettlementLot, spec: OutpostSpec) {
    chosen.set(lot, spec)
    nearby.add({ a: lot, b: lot, radius: 0, spec })
  }
  const order = lots.map(lot => ({ lot, trade: trades?.get(lot), key: mix(level.seed ^ Math.imul(Math.round(lot.x), 317) ^ Math.round(lot.y)) }))
    .sort((a, b) => Number(!!b.trade) - Number(!!a.trade) || a.key - b.key)
  for (const [i, { lot, key, trade }] of order.entries()) {
    const reserved = trade ?? lot.trade
    if (reserved) {
      const shop = designs.get(reserved)
      if (shop) {
        assign(lot, shop)
        continue
      }
    }
    const { x, y } = lot
    const farm = mill && Math.hypot(x - mill.x, y - mill.y) < 160
    const choices: CivilianSite[] = i >= total ? ['cottage', 'lodge']
      : farm ? ['granary', 'bakery', 'inn']
        : lot.suburb ? ['inn', 'smithy', 'granary', 'chapel']
          : Math.hypot(x - keep.x, y - keep.y) < 210 ? ['market', 'chapel', 'bakery', 'inn'] : ['smithy', 'market', 'inn', 'bakery', 'granary']
    if (lot.radius >= 25 && i >= total && (key % 3 === 0 || lots.length < 3)) continue
    for (let j = 0; j < choices.length; j++) {
      const spec = designs.get(choices[(key + j) % choices.length])
      if (!spec) continue
      const repeats = nearby(x, y).some(({ a, spec: placed }) => placed === spec && (a.x - x) ** 2 + (a.y - y) ** 2 < 125 ** 2)
      if (repeats && (lot.radius >= 25 || j + 1 < choices.length)) continue
      assign(lot, spec)
      break
    }
  }
  return chosen
}
