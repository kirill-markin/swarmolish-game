import { isGrandMetropolis } from '../city-wall.ts'
import { buildingCatalogs, recruitAt, standingRecruitAt, type OutpostJob, type OutpostSpec } from '../content/buildings.ts'
import { materialAt } from '../content/materials.ts'
import { races, type Race, type Tier } from '../content/races.ts'
import { baseDamage, settlementUnit } from '../content/creatures.ts'
import { guardStrike, tuneStrike, unit, unitCatalogs } from '../content/units.ts'
import { enclose, extent, fortGeometry, moatGeometry, outerBank, overlaps, overlapsWater, span, type Fort } from '../fort.ts'
import type { GameMode } from '../game-mode.ts'
import { random } from '../random.ts'
import { keepOverhang, projection, radius, siteSpec, towerSpec, type DefenderTuning, type GuardHome, type Level, type Point, type Tower } from '../world.ts'
import { tile } from '../terrain.ts'
import { hasSupportTarget, outskirts, populateLots, streetPosts } from './outskirts.ts'
import { recruitPost, strongholdReserves } from './recruits.ts'
import { assignPatrols, productionPlots } from './settlement-ground.ts'
import { landscape } from './terrain.ts'
import { resolveSettings } from './dimensions.ts'
import { choose, levelRoll, levelVersion, materialHp, settle, wallHits, type LevelSetting } from './level-recipe.ts'
import { cityCapacity, defenseTier } from './settlement-size.ts'
import { woodenBuildings } from './settlement-material.ts'
import { defendSuburbs } from './city-batteries.ts'
import { reserveYards } from './settlement-lots.ts'
import type { settlementPlan } from './settlement-plan.ts'
import type { WorldSite } from './world-network.ts'
import { openingKeep, worldVersion } from './opening-level.ts'

type Roll = ReturnType<typeof random>
type Settings = ReturnType<typeof resolveSettings>
type SupportJob = Extract<OutpostJob, 'barracks' | 'workshop'>

function offsets(variation: number, roll: Roll) {
  return (min: number, max: number) => {
    const spread = Math.floor((max - min) * variation / 2)
    return Math.round((min + max) / 2) + roll(2 * spread + 1) - spread
  }
}

function layout({ count, size, variation, wallHp, moat, health, supportCount, guardCount }: Settings, roll: Roll) {
  const hits = Math.floor(health)
  if (count === 1) {
    return { width: 480, height: wallHp ? 384 : 340, rows: [0], buildings: [{ x: 0, y: 0, hits }] }
  }
  // Reserve the central lane for a bombard and an outpost per row, clear of either courtyard.
  const margin = moat ? outerBank + 30 : wallHp ? extent + 46 : 120
  const lane = moat ? outerBank + 58 : wallHp ? extent + 66 : 140
  const width = Math.max(2 * (margin + lane + 8), 480 + Math.floor(size))
  const height = count === 2 ? Math.max(448, 340 + Math.floor(size)) : Math.max(780, 580 + Math.floor(size))
  const rows = count === 2 ? [guardCount ? -32 : 0] : [188 - height / 2, height / 2 - 220]
  if (count > 2 && roll(2)) rows.reverse()
  const between = offsets(variation, roll)
  const limit = Math.min(190, width / 2 - margin)
  const buildings = Array.from({ length: count }, (_, i) => {
    const single = count === 3 && i === 2
    const side = single ? (roll(2) ? 1 : -1) : i % 2 ? 1 : -1
    const x = single && !supportCount ? between(-limit, limit) : side * between(lane, limit)
    const y = rows[Math.floor(i / 2)] + between(-16, 16)
    return { x, y, hits }
  })
  return { width, height, rows, buildings }
}

function supports(number: number, { supportCount }: Settings, roll: Roll): SupportJob[] {
  if (!supportCount) return []
  if (number === 8) return ['barracks']
  if (number === 9) return ['workshop']
  if (supportCount === 2 || number === 10) return ['barracks', 'workshop']
  return [roll(2) ? 'barracks' : 'workshop']
}

function preferredFirst(specs: readonly OutpostSpec[], roll: Roll): readonly OutpostSpec[] {
  if (specs.length < 2) return specs
  const preferred = choose(specs, roll)!
  return [preferred, ...specs.filter(spec => spec !== preferred)]
}

type CentralSite = Point & { choices: readonly OutpostSpec[] }

function sites(rows: readonly number[], bombardCount: number, batteryChoices: readonly OutpostSpec[],
  choices: readonly (readonly OutpostSpec[])[], roll: Roll): CentralSite[] {
  const first = roll(rows.length)
  const slots = choices.map((_, i) => rows[(first + i) % rows.length])
  const support = choices.map((choices, i) => ({ choices, x: 0, y: slots[i] + 64 + roll(9) }))
  const battery = batteryChoices.length ? rows.slice(0, bombardCount).map(row => {
    const choices = preferredFirst(batteryChoices, roll)
    const offset = slots.includes(row) ? -96 + roll(13) : roll(49) - 24
    return { choices, x: 0, y: row + offset }
  }) : []
  return [...battery, ...support]
}

function selectDefender(race: Race, number: number, index: number) {
  const tier: Tier = number === 2 ? 0 : number < 5 ? 1 : ([2, 1, 0] as const)[index % 3]
  const ranged = number >= 11 && index % 3 === 2
  const creature = settlementUnit(race, ranged ? unit.archer : unitCatalogs[race].guards[tier])
  return { creature, tier, ranged }
}

function districtDefender(race: Race, number: number, index: number, settings: Settings) {
  const { guardHealthPercent, guardDamageBonusPercent, strikeRadius } = settings
  const { creature, tier, ranged } = selectDefender(race, number, index)
  const strike = !ranged && guardStrike(creature.powers)
  const tuning: DefenderTuning | undefined = strike ? {
    maxHp: Math.round(creature.body.maxHp * guardHealthPercent / 100),
    damage: Math.round(strike.damage * (1 + guardDamageBonusPercent / 100)),
    areaRadius: strike.shape === 'forwardCircle' ? Math.floor(strikeRadius) + tier - 2 : null,
  } : undefined
  return strike && tuning ? {
    creature: {
      ...creature,
      body: { ...creature.body, maxHp: tuning.maxHp },
      powers: tuneStrike(creature.powers, strike, tuning.damage, tuning.areaRadius),
    },
    tuning,
  } : { creature }
}

function posts(race: Race, number: number, buildings: readonly Point[], towers: readonly Tower[], fort: Fort | undefined, start: number, settings: Settings, roll: Roll): GuardHome[] {
  const { guardCount, guardVariation } = settings
  if (!guardCount) return []
  const between = offsets(guardVariation, roll)
  const sides = buildings.map(() => roll(2) ? 1 : -1)
  const standing = towers.map(t => standingRecruitAt(towerSpec(race, t), number, race))
  const reserveFor = standing.findIndex(recruit => recruit !== undefined)
  const recruit = standing[reserveFor]
  return Array.from({ length: guardCount }, (_, i) => {
    if (recruit !== undefined && i === guardCount - 1) {
      const producer = towers[reserveFor]
      const side = fort ? -Math.sign(buildings[fort.keep].x) : (roll(2) ? 1 : -1)
      return { x: producer.x + side * 48, y: producer.y + 100, creature: settlementUnit(race, recruit), reserveFor }
    }
    const defender = districtDefender(race, number, i, settings)
    const index = (start + i) % buildings.length
    const { x, y } = buildings[index]
    if (fort && index === fort.keep) {
      const flank = Math.sign(fort.gate.x - x) * (i === 0 ? 1 : -1)
      // Leave the bridge landing clear and post the sentries on the flanks.
      return { x: x + flank * (fort.moat ? 92 : 64), y: fort.moat ? y + outerBank - 10 : fort.gate.y + 26, ...defender }
    }
    const side = i < buildings.length ? sides[index] : -sides[index]
    return { x: x + side * between(50, 64), y: y + between(70, 90), ...defender }
  })
}

function invalidGuard(guard: GuardHome, message: string): number {
  if (guard.reserveFor !== undefined) return guard.reserveFor
  throw new RangeError(message)
}

type CentralConflict = [later: number, earlier: number]

function towerClearance(radiusA: number, radiusB: number): number {
  return radiusA + 6 * radius + radiusB + 6 * radius
}

function validateCentralLayout(level: Level): number | CentralConflict | undefined {
  const { width, height, buildings, towers, guards, fort } = level
  if (!(width > 0 && width <= 680 && height > 0 && height <= 780 && buildings.length >= 1 && buildings.length <= 4)) {
    throw new RangeError(`Invalid defense layout: ${width} × ${height} with ${buildings.length} keeps`)
  }
  const moat = fort && moatGeometry(fort, buildings[fort.keep])
  const strongholds = Object.values(buildingCatalogs[level.race].strongholds).flat()
  const keepRadius = Math.max(...strongholds.map(spec => spec.radius))
  const clearance = keepRadius + 6 * radius
  for (const [i, { x, y }] of buildings.entries()) {
    for (let j = 0; j < i; j++) {
      const dx = Math.abs(buildings[j].x - x)
      const dy = Math.abs(buildings[j].y - y)
      if (Math.hypot(dx, dy) < 2 * clearance || (dx < 144 && dy * projection < 152 + 16)) {
        throw new RangeError(`Keeps ${i} and ${j} overlap`)
      }
    }
  }
  for (const [i, t] of towers.entries()) {
    const spec = towerSpec(level.race, t)
    const space = spec.radius + 6 * radius
    if (width / 2 - Math.abs(t.x) < space || height / 2 - Math.abs(t.y) < 80
      || buildings.some(b => Math.hypot(b.x - t.x, b.y - t.y) < keepRadius + space)
      || guards.some(g => Math.hypot(g.x - t.x, g.y - t.y) < g.creature.body.radius + space)
      || fort?.walls.some(w => overlaps(w, t.x, t.y, space, fortGeometry(fort)))
      || (moat && overlapsWater(moat, t.x, t.y, space))) {
      return i
    }
    const earlier = towers.findIndex((other, j) => j < i && Math.hypot(other.x - t.x, other.y - t.y)
      < towerClearance(spec.radius, siteSpec(level, buildings.length + j).radius))
    if (earlier >= 0) return [i, earlier]
  }
  if (fort) {
    const center = buildings[fort.keep]
    const margin = moat ? outerBank + 6 * radius : extent + span
    if (width / 2 - Math.abs(center.x) < margin || height / 2 - Math.abs(center.y) < margin
      || fort.walls.some(w => overlaps(w, fort.gate.x, fort.gate.y, radius, fortGeometry(fort)))
      || (moat && overlapsWater(moat, fort.gate.x, moat.bridge.bottom, radius))) {
      throw new RangeError('Fort requires a clear gate and drawing space on every side')
    }
  }
  for (const [i, guard] of guards.entries()) {
    const { x, y, creature } = guard
    if (fort?.walls.some(w => overlaps(w, x, y, creature.body.radius, fortGeometry(fort)))
      || (moat && overlapsWater(moat, x, y, creature.body.radius))) {
      return invalidGuard(guard, `Guard ${i} overlaps a wall or water`)
    }
    const space = creature.body.radius + 6 * radius
    const edgeX = width / 2 - Math.abs(x)
    const edgeY = height / 2 - Math.abs(y)
    if (!(edgeX >= space && edgeY >= space && edgeY * projection + keepOverhang >= creature.appearance.height + 16)) {
      return invalidGuard(guard, `Guard ${i} at (${x}, ${y}) lacks map clearance`)
    }
    for (const b of buildings) {
      if (Math.hypot(b.x - x, b.y - y) < keepRadius + space) return invalidGuard(guard, `Guard ${i} crowds a keep`)
    }
    for (let j = 0; j < i; j++) {
      const other = guards[j]
      if (Math.hypot(other.x - x, other.y - y) < other.creature.body.radius + space) {
        return invalidGuard(guard, `Guards ${i} and ${j} lack surrounding space`)
      }
    }
  }
}

function placeCentralReserves(level: Level): Level | number {
  const guards = [...level.guards]
  const placed = { ...level, guards }
  for (const [i, tower] of level.towers.entries()) {
    const spec = towerSpec(level.race, tower)
    if (recruitAt(spec, level.number, level.race) === undefined || guards.some(guard => guard.reserveFor === i)) continue
    const reserve = recruitPost(placed, tower, i)
    if (!reserve) return i
    guards.push(reserve)
  }
  for (const [i, tower] of level.towers.entries()) {
    if (!hasSupportTarget(placed, tower, towerSpec(level.race, tower))) return i
  }
  return placed
}

function retryCentralPair(plots: CentralSite[], [later, earlier]: CentralConflict): void {
  const site = plots[later], neighbor = plots[earlier]
  const distance = Math.hypot(site.x - neighbor.x, site.y - neighbor.y)
  // Keep the later site's preferred recipe when an earlier alternative clears the lane.
  for (const [index, spec] of site.choices.entries()) {
    const match = neighbor.choices.findIndex(other => distance >= towerClearance(spec.radius, other.radius))
    if (match < 0) continue
    plots[later] = { ...site, choices: site.choices.slice(index) }
    plots[earlier] = { ...neighbor, choices: neighbor.choices.slice(match) }
    return
  }
  plots.splice(later, 1)
}

function centralLayout(floor: Omit<Level, 'towers' | 'guards'>, sites: readonly CentralSite[], start: number, settings: Settings, roll: Roll): Level {
  // A different producer can change the standing guard assignment. Reuse the post draws for that slot layout.
  const plots = [...sites]
  const draws: number[] = []
  const align = (n: number) => Math.ceil(n / (2 * tile)) * (2 * tile)
  const width = settings.count === 1 ? 768 : align(floor.width + 432)
  const height = settings.count === 1 ? 528 : align(floor.height + 240)
  for (;;) {
    const towers = plots.map(({ x, y, choices: [spec] }) => ({ x, y, buildingId: spec.contentId, maxHp: spec.maxHp }))
    let cursor = 0
    const guards = posts(floor.race, floor.number, floor.buildings, towers, floor.fort, start, settings, range => {
      const draw = draws[cursor] ?? roll(2 ** 32)
      draws[cursor++] = draw
      return Math.floor(draw / 2 ** 32 * range)
    })
    const bounds = { ...floor, towers, guards }
    const result = validateCentralLayout(bounds) ?? placeCentralReserves({ ...bounds, width, height })
    if (Array.isArray(result)) {
      retryCentralPair(plots, result)
      continue
    }
    if (typeof result !== 'number') return result
    const failed = result
    const plot = plots[failed]
    const remaining = plot.choices.slice(1)
    if (remaining.length) plots[failed] = { ...plot, choices: remaining }
    else plots.splice(failed, 1)
  }
}

function settingFor(seed: number, number: number): LevelSetting {
  // Keep the layout stream independent of the occupying army and its homeland.
  if (number <= 8) {
    const race = number >= 3 && number <= 5 ? 'demons' : 'humans'
    return { race, biome: races[race].homeland }
  }
  const roll = random(seed ^ Math.imul(number, 0x85ebca6b))
  const race = roll(65536) % 2 ? 'humans' : 'demons'
  const other = race === 'humans' ? 'demons' : 'humans'
  const native = roll(5) === 0 ? other : race
  return { race, biome: races[native].homeland }
}

export function generateLevel(seed: number, number: number, setting?: LevelSetting): Level {
  if (!Number.isSafeInteger(number) || number < 1) throw new RangeError(`Expected a positive level number, got ${number}`)
  const resolved = setting ?? settingFor(seed, number)
  if (number === 1) return openingLevel(seed, resolved)
  const roll = levelRoll(seed, number)
  const level = defenses(seed, number, resolved, roll)
  const terrain = landscape(level, roll, resolved.bearings)
  const settled = { ...level, terrain }
  return { ...settled, guards: assignPatrols(settled, false), terrain: { ...terrain, plots: productionPlots(settled) } }
}

export function defenses(seed: number, number: number, { race, biome }: LevelSetting, roll = levelRoll(seed, number)): Level {
  const { strongholds, outposts, fortifications } = buildingCatalogs[race]
  const difficulty = resolveSettings(number, roll)
  const settings = fortifications ? difficulty : { ...difficulty, wallHp: 0, moat: 0 }
  const { count, wallHp, bombardCount } = settings
  const bounds = layout(settings, roll)
  const { width, height, rows, buildings: plots } = bounds
  const start = roll(count)
  const siteDifficulty = number <= 5 ? 1 : number
  const activeStrongholds = Object.values(strongholds).flat()
  const secondary = [strongholds.manor, ...(strongholds.abbey.length ? [strongholds.abbey] : []), strongholds.keep]
  const buildings = plots.map((plot, i) => {
    const choices = number < 3 ? strongholds.hut : number < 5 ? strongholds.manor
      : i === start ? strongholds.keep : secondary[roll(secondary.length)]
    const village = number > 10 && number % 5 === 1 && i === (start + 1) % count
    return settle(plot, choose(village ? strongholds.hut : choices, roll)!, siteDifficulty, bounds, activeStrongholds)
  })
  const gate = roll(2) ? span : -span
  const full = number === 10 || (number > 10 && roll(2))
  const dryLeft = number === 7 ? gate > 0 : roll(2)
  const moat = full ? 'full' : dryLeft ? 'left' : 'right'
  let fort: Level['fort']
  if (wallHp && fortifications) {
    const rampart = choose(fortifications.rampart, roll)
    const gateSpec = choose(fortifications.gate, roll)
    const rampartMaterial = materialAt(rampart.materialSchedule, number)
    fort = {
      ...enclose(buildings[start], start, gate, materialHp(wallHits(number, wallHp), rampartMaterial)),
      ...(settings.moat && { moat }),
      garrison: rampart.garrison,
      buildingIds: { rampart: rampart.contentId, gate: gateSpec.contentId },
      materials: { rampart: rampartMaterial, gate: materialAt(gateSpec.materialSchedule, number) },
    }
  }
  const supportSites = supports(number, settings, roll)
    .map(job => preferredFirst(outposts[job] ?? [], roll)).filter(choices => choices.length)
  const central = sites(rows, bombardCount, outposts.bombard ?? [], supportSites, roll)
  const floor = { seed, version: levelVersion, number, race, biome, width, height, buildings, ...(fort && { fort }) }
  const open = centralLayout(floor, central, start, settings, roll)
  const houses = outposts.house ?? []
  const mills = outposts.mill ?? []
  const housing = Array.from({ length: settings.houseCount }, () => {
    const [preferred, alternate] = roll(3) ? [houses, mills] : [mills, houses]
    return preferred.length ? [...preferredFirst(preferred, roll), ...alternate] : preferredFirst(alternate, roll)
  })
  const district = random(seed ^ Math.imul(number, 0x4a2d9d65))
  const specialist = Object.values(outposts).flat().find(spec =>
    spec.placementOdds !== undefined && recruitAt(spec, number, race) !== undefined && district(spec.placementOdds) === 0)
  const outskirtsSites = [
    ...(specialist && housing.length ? [[specialist, ...housing[0]]] : []),
    ...Array.from({ length: settings.watchCount }, () => preferredFirst(outposts.watchtower ?? [], roll)),
    ...Array.from({ length: settings.hospitalCount }, () => preferredFirst(outposts.hospital ?? [], roll)),
    ...housing.slice(specialist ? 1 : 0),
  ].filter(choices => choices.length)
  const placed = outskirts(open, outskirtsSites, start, roll)
  const level = {
    ...open,
    guards: placed.guards,
    towers: placed.towers.map(tower => {
      const spec = towerSpec(race, tower)
      const material = materialAt(spec.materialSchedule, siteDifficulty)
      return { ...tower, maxHp: materialHp(tower.maxHp / baseDamage, material), garrison: spec.garrison, material }
    }),
  }
  const reserveTicks = level.towers.map((tower, i) => placed.guards.some(guard => guard.reserveFor === i)
    ? towerSpec(race, tower).recruit!.ticks : 0)
  return strongholdReserves({ ...level, reserveTicks })
}

const districtSizes = {
  farm: { min: 1, max: 4, guards: 1, watches: 0 },
  village: { min: 5, max: 15, guards: 3, watches: 1 },
  town: { min: 15, max: 35, guards: 7, watches: 2 },
  city: { min: 35, max: 80, guards: 7, watches: 4 },
  citadel: { min: 80, max: 110, guards: 7, watches: 6 },
  metropolis: { min: 210, max: 250, guards: 30, watches: 16 },
}

export function campaignDefenses(site: WorldSite, plan: ReturnType<typeof settlementPlan>, mode: GameMode) {
  const number = defenseTier(site)
  const { seed, race, biome, footprint: { scale } } = site
  const { width, height, keep, lots, fort, cityWall } = plan
  const { strongholds, outposts } = buildingCatalogs[race]
  const roll = levelRoll(seed, number)
  const settings = resolveSettings(number, roll)
  const size = districtSizes[scale]
  const large = cityWall && isGrandMetropolis(cityWall)
  const limit = large ? cityCapacity(site)
    : site.wards && scale === 'citadel' ? 190 : site.wards && scale === 'city' ? 110
    : site.openingVillage === 'small' ? 7 : size.max
  const minimum = site.giant ? site.fortified ? 650 : 500
    : site.fortified && site.landmark && large ? 320
    : site.wards && scale === 'city' ? size.max : site.openingVillage === 'large' ? 10 : size.min
  const capacity = Math.min(limit, lots.length + 1)
  const target = site.town ? Math.min(capacity, Math.ceil(site.town.level * .7))
    : capacity <= minimum ? capacity : minimum + roll(capacity - minimum + 1)
  // Large parcels come first in the planner's seeded order. The keep has its own site.
  const occupied = lots.slice(0, target - 1)
  const farm = scale === 'farm', village = scale === 'village'
  const metropolis = scale === 'metropolis'
  const outpost = site.kind === 'Outpost'
  const guardFloor = metropolis ? Math.ceil(target / 11) : outpost || scale === 'citadel' ? 4 : cityWall?.outwork ? 2 : site.town ? 1 : 0
  const guardCount = Math.min(size.guards, metropolis ? guardFloor + settings.guardCount : Math.max(guardFloor, settings.guardCount))
  const church = guardCount > 0 && village && number >= 5 && strongholds.abbey.length > 0 && !roll(5)
  const seat = farm || number < 3 ? strongholds.hut : church ? strongholds.abbey
    : village || number < 5 || site.kind === 'Town' ? strongholds.manor : strongholds.keep
  const tier = woodenBuildings(site.kind, number, plan.layout, mode) ? 1 : number
  const building = settle({ ...keep, hits: Math.floor(settings.health) }, choose(seat, roll)!, tier, plan, seat)
  const level: Level = {
    seed, number, version: worldVersion, race, biome, width, height, buildings: [building], towers: [], guards: [],
    ...(site.town && { town: site.town }),
    ...(fort && { fort }), ...(cityWall && { cityWall }),
  }
  if (site.starterVillage) {
    const mill = outposts.mill?.[0]
    if (!mill) throw new RangeError(`Missing windmill for ${site.name} on seed ${seed}`)
    const guards = streetPosts(plan, [
      { creature: settlementUnit(race, unit.infantry) },
      ...Array.from({ length: 5 }, () => ({ creature: settlementUnit(race, unit.worker) })),
    ], level)
    return { level: populateLots({ ...level, guards }, occupied, [mill], tier, site, plan), occupied }
  }
  const { frontline, ranged } = unitCatalogs[race].opening
  const rotation = farm ? [unit.worker] : village ? [frontline, ranged]
    : race === 'humans' ? [unit.infantry, unit.fast, ranged, unit.medic, unit.infantry, ranged]
    : [scale === 'town' ? frontline : unit.medic, unit.infantry, ranged, unit.flier, frontline, ranged]
  const defenders = Array.from({ length: guardCount }, (_, i) => ({
    creature: settlementUnit(race, rotation[i % rotation.length]),
  }))
  if (metropolis) {
    const guardians = Array.from({ length: site.giant ? 2 : 1 }, () => ({ creature: settlementUnit(race, unit.legendary) }))
    defenders.unshift(...guardians)
  }
  const guards = streetPosts(plan, defenders, level)
  const choices: OutpostSpec[] = []
  function add(job: OutpostJob, count: number) {
    for (let i = 0; i < count; i++) {
      const spec = choose(outposts[job] ?? [], roll)
      if (spec) choices.push(spec)
    }
  }
  if (metropolis) {
    if (race === 'demons') {
      add('menagerie', 1)
      add('aviary', 2)
    } else add('hospital', 2)
    add('barracks', 2 + roll(3))
    add('workshop', 1)
    add('stables', 2)
    add('bombard', 2 + Math.ceil(target / 30) + roll(2))
    add('watchtower', Math.min(size.watches, 2 + Math.ceil(target / 19) + roll(2)))
  } else if (outpost) {
    add('bombard', 1)
    add('watchtower', size.watches)
    add('barracks', 1)
  } else {
    if (!farm && !village) {
      for (const job of supports(number, settings, roll)) add(job, 1)
      add('hospital', settings.hospitalCount)
      const specialist = Object.values(outposts).flat().find(spec => spec.placementOdds !== undefined
        && recruitAt(spec, number, race) !== undefined && roll(spec.placementOdds) === 0)
      if (specialist) choices.push(specialist)
      add('bombard', Math.min(settings.bombardCount, scale === 'town' ? 1 : 2))
    }
    if (!village || !roll(4)) add('watchtower', Math.min(settings.watchCount, size.watches))
  }
  const fortified = plan.layout >= 11 && (metropolis || scale === 'citadel' || scale === 'city')
  if (fortified || plan.layout >= 11 && scale === 'town' && !outpost) defendSuburbs(site, occupied, choices)
  if (fortified || cityWall?.outwork) {
    // Allocate the city's defenses to the reserved positions before adding any shortfall.
    for (const job of ['watchtower', 'bombard', 'barracks'] as const) {
      const extra = fortified && metropolis ? { watchtower: 5, bombard: 3, barracks: 1 }[job] : 0
      const positions = occupied.filter(lot => lot.battery === job).length + extra
      const allocated = choices.filter(spec => spec.art === job).length
      if (positions > allocated) add(job, positions - allocated)
    }
  }
  add('mill', 1)
  if (!farm) add('house', Math.min(settings.houseCount - 1, village || scale === 'town' ? 1 : 3))
  const parcels = plan.layout >= 9 ? reserveYards(occupied, lots, keep, choices) : occupied
  return { level: strongholdReserves(populateLots({ ...level, guards }, parcels, choices, tier, site, plan)), occupied: parcels }
}

export function openingLevel(seed: number, { race, biome, bearings }: LevelSetting): Level {
  const roll = levelRoll(seed, 1)
  roll(1) // The starting keep slot still advances the stream.
  const { strongholds } = buildingCatalogs[race]
  const hut = choose(strongholds.hut, roll)
  const building = openingKeep(race, hut)
  // The published gate side, dry flank and support row draws precede terrain even without defenses.
  roll(2)
  roll(2)
  roll(1)
  const level: Level = {
    seed, version: levelVersion, number: 1, race, biome, width: 768, height: 528,
    buildings: [building], towers: [], guards: [], reserveTicks: [],
  }
  return { ...level, terrain: { ...landscape(level, roll, bearings), plots: [] } }
}
