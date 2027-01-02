import { buildingCatalogs, recruitAt, type OutpostSpec } from '../content/buildings.ts'
import type { Race } from '../content/races.ts'
import { unit, type UnitSlot } from '../content/units.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import { crossesCityWall, type CitySection } from '../city-wall.ts'
import { crossesWater, type Moat } from '../fort.ts'
import { productionDoor } from '../world-core.ts'
import type { Point } from '../world.ts'
import { settlementUnit } from '../content/creatures.ts'
import { postRadius } from './recruits.ts'
import { squareKind, squarePoint } from './settlement-squares.ts'
import type { SettlementLot } from './settlement-lots.ts'
import type { WorldSite } from './world-network.ts'
import { defenseTier } from './settlement-size.ts'

// Give the biggest formations the longest yards. Smaller cities rotate the roster by seed.
export function paradeUnits(race: Race, seed: number, squares: readonly Street[]): UnitSlot[] {
  const roster = [unit.infantry, unit.archer, unit.fast, unit.worker, unit.engineer, unit.medic, unit.flier]
  const units = squares.map((_, i) => roster[(seed + i) % roster.length])
  const heavy = race === 'humans' ? [unit.flier, unit.engineer] : [unit.medic]
  const longest = squares.map(({ a, b }, i) => ({ i, length: Math.hypot(a.x - b.x, a.y - b.y) }))
    .sort((a, b) => b.length - a.length)
  for (const slot of heavy) {
    const index = units.indexOf(slot)
    if (index < 0) continue
    const { i } = longest.shift()!
    units[index] = units[i]
    units[i] = slot
  }
  return units
}

// A regiment uses the existing wartime production rules, including the exit and cooldown.
function paradeProducers(race: Race, seed: number, tier: number, squares: Street[]) {
  const trainers = new Map<UnitSlot, OutpostSpec>()
  for (const spec of buildingCatalogs[race].byId.values()) {
    if (!('maxHp' in spec) || !spec.recruit) continue
    const slot = recruitAt(spec, tier, race)
    if (slot !== undefined) trainers.set(slot, spec)
  }
  return paradeUnits(race, seed, squares).map((slot, i) => {
    const spec = trainers.get(slot)
    if (!spec) throw new RangeError(`Missing ${race} producer for parade unit ${slot}`)
    return { slot, spec, square: squares[i] }
  }).sort((a, b) => b.spec.radius - a.spec.radius)
}

export type DrillPost = { spec: OutpostSpec, door: Point, home: Point, size: number }

// Protect an entire exit before residential lots and street guards take the adjoining land.
export function reserveRegiments(site: WorldSite, streets: Street[], lots: SettlementLot[],
  available: (p: Point, radius: number, frontage: Point) => boolean, walls: CitySection[], moat: Moat | undefined) {
  const squares = streets.filter(s => squareKind(s) === 'parade')
  const companies = paradeProducers(site.race, site.seed, defenseTier(site), squares)
  for (const { slot, spec, square } of companies) {
    const size = postRadius(settlementUnit(site.race, slot))
    const { radius } = spec
    const center = squarePoint(square, .5, 0)
    const roads = streets.map((s, street) => ({ s, street, gap: distanceToSegmentSquared(center, s.a, s.b) }))
      .filter(({ s, gap }) => gap < 650 ** 2 && (s === square || !squareKind(s)))
      .sort((a, b) => a.gap - b.gap)
    function place() {
      for (const { s, street } of roads) {
        for (const offset of [radius + 5, -radius - 74, radius + 24, -radius - 52]) {
          for (const t of [.5, .25, .75, .1, .9, 0, 1]) {
            const p = squarePoint(s, t, offset + Math.sign(offset) * s.radius)
            const frontage = squarePoint(s, t, 0)
            if (!available(p, radius, frontage)) continue
            const door = productionDoor(p, radius, size)
            const home = { x: door.x, y: door.y + Math.max(30, 2 * size + 1) }
            if (squares.some(q => Math.min(distanceToSegmentSquared(door, q.a, q.b),
              distanceToSegmentSquared(home, q.a, q.b)) < (q.radius + size) ** 2)) continue
            if (crossesCityWall(walls, door, home, size + 4)
              || moat && crossesWater(moat, door.x, door.y, home.x, home.y, size + 4)) continue
            if (lots.some(l => distanceToSegmentSquared(l, door, home) < (l.radius + size + 8) ** 2)) continue
            lots.push({ ...p, street, frontage, radius, suburb: false, drill: { spec, door, home, size } })
            return
          }
        }
      }
      throw new RangeError(`No frontage for ${spec.name} in district ${site.seed}`)
    }
    place()
  }
}
