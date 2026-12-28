import type { Biome } from '../content/biomes.ts'
import { buildingCatalogs, recruitAt, standingRecruitAt, type OutpostJob, type OutpostSpec, type StrongholdSpec } from '../content/buildings.ts'
import { materialAt, materialFor, type MaterialId } from '../content/materials.ts'
import { races, type Race, type Tier } from '../content/races.ts'
import { baseDamage, settlementUnit } from '../content/creatures.ts'
import { tuneStrike, unitCatalogs } from '../content/units.ts'
import { enclose, extent, fortGeometry, moatGeometry, outerBank, overlaps, overlapsWater, span, type Fort } from '../fort.ts'
import { random } from '../random.ts'
import { keepOverhang, projection, radius, siteSpec, towerSpec, type Building, type DefenderTuning, type GuardHome, type Level, type Point, type Tower } from '../world.ts'
import { tile } from '../terrain.ts'
import { hasSupportTarget, outskirts } from './outskirts.ts'
import { recruitPost } from './recruits.ts'
import { assignPatrols, productionPlots } from './settlement-ground.ts'
import { landscape } from './terrain.ts'
import { resolveSettings } from './dimensions.ts'

type Roll = ReturnType<typeof random>
type Settings = ReturnType<typeof resolveSettings>
type SupportJob = Extract<OutpostJob, 'barracks' | 'workshop' | 'arsenal'>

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
  const height = count === 2 ? Math.max(448, 340 + Math.floor(size)) : Math.max(760, 580 + Math.floor(size))
  const rows = count === 2 ? [guardCount ? -32 : 0] : [180 - height / 2, height / 2 - 230]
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

function supports(number: number, { count, guardCount, supportCount }: Settings, roll: Roll): SupportJob[] {
  if (!supportCount) return []
  if (number === 8) return ['barracks']
  if (number === 9) return ['workshop']
  if (number === 10) return ['arsenal', roll(2) ? 'barracks' : 'workshop']
  const choices: SupportJob[] = ['workshop']
  if (guardCount > 1) choices.push('barracks')
  if (guardCount > count) choices.push('arsenal')
  return Array.from({ length: supportCount }, () => choices.splice(roll(choices.length), 1)[0])
}

function choose<T>(choices: readonly [T, ...T[]], roll: Roll): T
function choose<T>(choices: readonly T[], roll: Roll): T | undefined
function choose<T>(choices: readonly T[], roll: Roll): T | undefined {
  return choices.length > 1 ? choices[roll(choices.length)] : choices[0]
}

function preferredFirst(specs: readonly OutpostSpec[], roll: Roll): readonly OutpostSpec[] {
  if (specs.length < 2) return specs
  const preferred = choose(specs, roll)!
  return [preferred, ...specs.filter(spec => spec !== preferred)]
}

type CentralSite = Point & { choices: readonly OutpostSpec[] }

function sites(rows: readonly number[], bombardCount: number, batteryChoices: readonly OutpostSpec[],
  choices: readonly (readonly OutpostSpec[])[], start: number, roll: Roll): CentralSite[] {
  // The first double-guarded keep always has an inward post in recovery range.
  const recovery = choices.findIndex(([spec]) => spec.support?.kind === 'recovery')
  const first = recovery < 0 ? roll(rows.length) : Math.floor(start / 2)
  const slots = choices.map((_, i) => rows[(first + i) % rows.length])
  if (recovery === 1) slots.reverse()
  const support = choices.map((choices, i) => ({ choices, x: 0, y: slots[i] + 64 + roll(9) }))
  const battery = batteryChoices.length ? rows.slice(0, bombardCount).map(row => {
    const choices = preferredFirst(batteryChoices, roll)
    const offset = slots.includes(row) ? -96 + roll(13) : roll(49) - 24
    return { choices, x: 0, y: row + offset }
  }) : []
  return [...battery, ...support]
}

function posts(race: Race, number: number, buildings: readonly Point[], towers: readonly Tower[], fort: Fort | undefined, start: number, settings: Settings, rangedPosts: readonly OutpostSpec[], roll: Roll): GuardHome[] {
  const { guardCount, guardHp, damage, strikeRadius, guardVariation } = settings
  if (!guardCount) return []
  const ranks: Tier[] = number === 2 ? [0] : number < 5 ? [1] : [2, 1, 0]
  const between = offsets(guardVariation, roll)
  const sides = buildings.map(() => roll(2) ? 1 : -1)
  const standing = towers.map(t => standingRecruitAt(towerSpec(race, t), number, race))
  const reserveFor = standing.findIndex(recruit => recruit !== undefined)
  const recruit = standing[reserveFor]
  return Array.from({ length: guardCount }, (_, i) => {
    const tier = ranks[i % ranks.length]
    if (recruit !== undefined && i === guardCount - 1) {
      const producer = towers[reserveFor]
      const side = fort ? -Math.sign(buildings[fort.keep].x) : (roll(2) ? 1 : -1)
      return { x: producer.x + side * 48, y: producer.y + 100, creature: settlementUnit(race, recruit), reserveFor }
    }
    const rangedPost = number >= 11 && i % 3 === 2 ? choose(rangedPosts, roll) : undefined
    const ranged = rangedPost && recruitAt(rangedPost, number, race)
    const creature = settlementUnit(race, ranged ?? unitCatalogs[race].guards[tier])
    const strike = ranged === undefined && creature.powers.find(power => power.shape === 'forwardCircle')
    const tuning: DefenderTuning | undefined = strike ? {
      maxHp: Math.floor(guardHp) * baseDamage,
      damage: Math.floor(damage) * baseDamage,
      areaRadius: Math.floor(strikeRadius) + tier - 2,
    } : undefined
    const defender = strike && tuning ? {
      creature: {
        ...creature,
        body: { ...creature.body, maxHp: tuning.maxHp },
        powers: tuneStrike(creature.powers, strike, tuning.damage, tuning.areaRadius),
      },
      tuning,
    } : { creature }
    const index = (start + i) % buildings.length
    const { x, y } = buildings[index]
    if (fort && index === fort.keep) {
      const flank = Math.sign(fort.gate.x - x) * (i === 0 ? 1 : -1)
      return { x: x + flank * 64, y: fort.moat ? y + outerBank + 20 : fort.gate.y + 26, ...defender }
    }
    const side = i < buildings.length ? sides[index] : -sides[index]
    return { x: x + side * between(46, 64), y: y + between(70, 90), ...defender }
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
  const keepRoof = Math.max(...strongholds.map(spec => spec.height))
  const clearance = keepRadius + 6 * radius
  for (const [i, { x, y }] of buildings.entries()) {
    const edgeX = width / 2 - Math.abs(x)
    const edgeY = height / 2 - Math.abs(y)
    if (!(edgeX >= Math.max(clearance, 72) && edgeY >= clearance && edgeY * projection + keepOverhang >= keepRoof + 16)) {
      throw new RangeError(`Keep ${i} at (${x}, ${y}) lacks map clearance`)
    }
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
    if (!hasSupportTarget(placed, tower, towerSpec(level.race, tower), undefined)) return i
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

function centralLayout(floor: Omit<Level, 'towers' | 'guards'>, sites: readonly CentralSite[], start: number, settings: Settings,
  rangedPosts: readonly OutpostSpec[], roll: Roll): Level {
  // A different producer can change the standing guard assignment. Reuse the post draws for that slot layout.
  const plots = [...sites]
  const draws: number[] = []
  const align = (n: number) => Math.ceil(n / (2 * tile)) * (2 * tile)
  const width = settings.count === 1 ? 768 : align(floor.width + 432)
  const height = settings.count === 1 ? 528 : align(floor.height + 240)
  for (;;) {
    const towers = plots.map(({ x, y, choices: [spec] }) => ({ x, y, buildingId: spec.contentId, maxHp: spec.maxHp }))
    let cursor = 0
    const guards = posts(floor.race, floor.number, floor.buildings, towers, floor.fort, start, settings, rangedPosts, range => {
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

function materialHp(hits: number, material: MaterialId): number {
  const { hpScale } = materialFor(material)
  const hp = Math.round(hits * hpScale) * baseDamage
  if (!Number.isSafeInteger(hp) || hp < 1) {
    throw new RangeError(`Invalid HP ${hp} for material ${material} from ${hits} hits at scale ${hpScale}, expected a positive safe integer`)
  }
  return hp
}

function settle({ x, y, hits }: Point & { hits: number }, spec: StrongholdSpec, number: number): Building {
  const material = materialAt(spec.materialSchedule, number)
  return { x, y, maxHp: materialHp(hits * spec.durability, material), buildingId: spec.contentId, garrison: spec.garrison, material }
}

type Setting = Readonly<{ race: Race, biome: Biome, bearings?: readonly Point[] }>

function settingFor(seed: number, number: number): Setting {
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

export function generateLevel(seed: number, number: number, setting?: Setting): Level {
  if (seed !== (seed >>> 0)) throw new RangeError(`Expected an unsigned 32-bit run seed, got ${seed}`)
  if (!Number.isSafeInteger(number) || number < 1) throw new RangeError(`Expected a positive level number, got ${number}`)
  const roll = random(seed ^ Math.imul(number, 0x9e3779b9) ^ Math.floor(number / 2 ** 32))
  const { race, biome, bearings } = setting ?? settingFor(seed, number)
  const { strongholds, outposts, fortifications } = buildingCatalogs[race]
  const difficulty = resolveSettings(number, roll)
  const settings = fortifications ? difficulty : { ...difficulty, wallHp: 0, moat: 0 }
  const { count, wallHp, bombardCount } = settings
  const { width, height, rows, buildings: plots } = layout(settings, roll)
  const start = roll(count)
  const secondary = [strongholds.manor, ...(strongholds.abbey.length ? [strongholds.abbey] : []), strongholds.keep]
  const buildings = plots.map((plot, i) => {
    const choices = number < 3 ? strongholds.hut : number < 5 ? strongholds.manor
      : i === start ? strongholds.keep : secondary[roll(secondary.length)]
    const village = number > 10 && number % 5 === 1 && i === (start + 1) % count
    return settle(plot, choose(village ? strongholds.hut : choices, roll)!, number)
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
      ...enclose(buildings[start], start, gate, materialHp(Math.floor(wallHp), rampartMaterial)),
      ...(settings.moat && { moat }),
      garrison: rampart.garrison,
      buildingIds: { rampart: rampart.contentId, gate: gateSpec.contentId },
      materials: { rampart: rampartMaterial, gate: materialAt(gateSpec.materialSchedule, number) },
    }
  }
  const supportSites = supports(number, settings, roll)
    .map(job => preferredFirst(outposts[job] ?? [], roll)).filter(choices => choices.length)
  const central = sites(rows, bombardCount, outposts.bombard ?? [], supportSites, start, roll)
  const floor = { seed, version: 14, number, race, biome, width, height, buildings, ...(fort && { fort }) }
  const open = centralLayout(floor, central, start, settings, outposts.watchtower ?? [], roll)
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
      const material = materialAt(spec.materialSchedule, number)
      return { ...tower, maxHp: materialHp(tower.maxHp / baseDamage, material), garrison: spec.garrison, material }
    }),
  }
  const terrain = landscape(level, roll, bearings)
  const settled = { ...level, terrain }
  const reserveTicks = level.towers.map((tower, i) => placed.guards.some(guard => guard.reserveFor === i)
    ? towerSpec(race, tower).recruit!.ticks : 0)
  return { ...settled, reserveTicks, guards: assignPatrols(settled), terrain: { ...terrain, plots: productionPlots(settled) } }
}
