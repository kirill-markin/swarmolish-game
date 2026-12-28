import type { Biome } from '../content/biomes.ts'
import { fortifications, outpostSpec, outposts, recruitAt, strongholds, type Outpost, type Stronghold } from '../content/buildings.ts'
import { materialAt, materialFor, type MaterialId } from '../content/materials.ts'
import { races, type Race, type Tier } from '../content/races.ts'
import { baseDamage, settlementUnit } from '../content/creatures.ts'
import { unitCatalogs, type Power, type PowerList } from '../content/units.ts'
import { enclose, extent, moatGeometry, outerBank, overlaps, overlapsWater, span, type Fort } from '../fort.ts'
import { random } from '../random.ts'
import { supportRange } from '../simulation/support.ts'
import { keepOverhang, projection, radius, siteSpec, towerRadius, type Building, type GuardHome, type Level, type Point, type Tower } from '../world.ts'
import { tile } from '../terrain.ts'
import { outskirts } from './outskirts.ts'
import { recruitPost } from './recruits.ts'
import { assignPatrols, productionPlots } from './settlement-ground.ts'
import { landscape } from './terrain.ts'
import { resolveSettings } from './dimensions.ts'

type Roll = ReturnType<typeof random>
type Settings = ReturnType<typeof resolveSettings>
type Support = Extract<Outpost, 'barracks' | 'workshop' | 'arsenal'>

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

function supports(number: number, { count, guardCount, supportCount }: Settings, roll: Roll): Support[] {
  if (!supportCount) return []
  if (number === 8) return ['barracks']
  if (number === 9) return ['workshop']
  if (number === 10) return ['arsenal', roll(2) ? 'barracks' : 'workshop']
  const choices: Support[] = ['workshop']
  if (guardCount > 1) choices.push('barracks')
  if (guardCount > count) choices.push('arsenal')
  return Array.from({ length: supportCount }, () => choices.splice(roll(choices.length), 1)[0])
}

function sites(rows: readonly number[], bombardCount: number, kinds: readonly Support[], start: number, roll: Roll): Tower[] {
  // The first double-guarded keep always has an inward post in arsenal range.
  const arsenal = kinds.indexOf('arsenal')
  const first = arsenal < 0 ? roll(rows.length) : Math.floor(start / 2)
  const slots = kinds.map((_, i) => rows[(first + i) % rows.length])
  if (arsenal === 1) slots.reverse()
  const support = kinds.map((kind, i) => ({
    kind, x: 0, y: slots[i] + 64 + roll(9), maxHp: outposts[kind].maxHp,
  }))
  const battery = rows.slice(0, bombardCount).map(row => {
    const offset = slots.includes(row) ? -96 + roll(13) : roll(49) - 24
    return { x: 0, y: row + offset, maxHp: outposts.bombard.maxHp }
  })
  return [...battery, ...support]
}

function tuneStrike(powers: PowerList, strike: Extract<Power, { shape: 'forwardCircle' }>, damage: number, areaRadius: number): PowerList {
  const tuned = { ...strike, damage, areaRadius }
  const [first, ...others] = powers
  return [first === strike ? tuned : first, ...others.map(power => power === strike ? tuned : power)]
}

function posts(race: Race, number: number, buildings: readonly Point[], towers: readonly Tower[], fort: Fort | undefined, start: number, settings: Settings, roll: Roll): GuardHome[] {
  const { guardCount, guardHp, damage, strikeRadius, guardVariation } = settings
  if (!guardCount) return []
  const ranks: Tier[] = number === 2 ? [0] : number < 5 ? [1] : [2, 1, 0]
  const between = offsets(guardVariation, roll)
  const sides = buildings.map(() => roll(2) ? 1 : -1)
  const reserveFor = towers.findIndex(t => t.kind === 'barracks')
  return Array.from({ length: guardCount }, (_, i) => {
    const reserve = reserveFor >= 0 && i === guardCount - 1
    const tier = ranks[i % ranks.length]
    if (reserve) {
      const barracks = towers[reserveFor]
      const recruit = recruitAt(barracks.kind, number, race)
      if (recruit === undefined) throw new RangeError(`No ${race} recruit for barracks at difficulty ${number}`)
      const side = fort ? -Math.sign(buildings[fort.keep].x) : (roll(2) ? 1 : -1)
      return { x: barracks.x + side * 48, y: barracks.y + 100, creature: settlementUnit(race, recruit), reserveFor }
    }
    const ranged = number >= 11 && i % 3 === 2 ? recruitAt('watchtower', number, race) : undefined
    const creature = settlementUnit(race, ranged ?? unitCatalogs[race].guards[tier])
    const strike = ranged === undefined && creature.powers.find(power => power.shape === 'forwardCircle')
    const trained = strike ? {
      ...creature,
      body: { ...creature.body, maxHp: Math.floor(guardHp) * baseDamage },
      powers: tuneStrike(creature.powers, strike, Math.floor(damage) * baseDamage, Math.floor(strikeRadius) + tier - 2),
    } : creature
    const index = (start + i) % buildings.length
    const { x, y } = buildings[index]
    if (fort && index === fort.keep) {
      const flank = Math.sign(fort.gate.x - x) * (i === 0 ? 1 : -1)
      return { x: x + flank * 64, y: fort.moat ? y + outerBank + 20 : fort.gate.y + 26, creature: trained }
    }
    const side = i < buildings.length ? sides[index] : -sides[index]
    return { x: x + side * between(46, 64), y: y + between(70, 90), creature: trained }
  })
}

function validate({ width, height, buildings, towers, guards, fort }: Level): void {
  if (!(width > 0 && width <= 680 && height > 0 && height <= 780 && buildings.length >= 1 && buildings.length <= 4)) {
    throw new RangeError(`Invalid defense layout: ${width} × ${height} with ${buildings.length} keeps`)
  }
  const moat = fort && moatGeometry(fort, buildings[fort.keep])
  const clearance = towerRadius + 6 * radius
  for (const [i, { x, y }] of buildings.entries()) {
    const edgeX = width / 2 - Math.abs(x)
    const edgeY = height / 2 - Math.abs(y)
    if (!(edgeX >= Math.max(clearance, 72) && edgeY >= clearance && edgeY * projection + keepOverhang >= 115 + 16)) {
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
    const space = siteSpec({ buildings, towers }, buildings.length + i).radius + 6 * radius
    if (width / 2 - Math.abs(t.x) < space || height / 2 - Math.abs(t.y) < 80
      || buildings.some(b => Math.hypot(b.x - t.x, b.y - t.y) < towerRadius + space)
      || guards.some(g => Math.hypot(g.x - t.x, g.y - t.y) < g.creature.body.radius + space)
      || towers.slice(0, i).some((other, j) => Math.hypot(other.x - t.x, other.y - t.y)
        < space + siteSpec({ buildings, towers }, buildings.length + j).radius + 6 * radius)
      || fort?.walls.some(w => overlaps(w, t.x, t.y, space))
      || (moat && overlapsWater(moat, t.x, t.y, space))) {
      throw new RangeError(`Tower ${i} lacks attack space`)
    }
    const inRange = (p: Point) => Math.hypot(p.x - t.x, p.y - t.y) <= supportRange
    if (t.kind === 'workshop' && !buildings.some(inRange)) throw new RangeError(`Workshop ${i} cannot repair a keep`)
    if (t.kind === 'arsenal' && !guards.some(g => g.reserveFor === undefined && inRange(g))) {
      throw new RangeError(`Arsenal ${i} has no active guard in range`)
    }
    if (t.kind === 'barracks' && guards.filter(g => g.reserveFor === i).length !== 1) {
      throw new RangeError(`Barracks ${i} needs one reserve post`)
    }
  }
  if (fort) {
    const center = buildings[fort.keep]
    const margin = moat ? outerBank + 6 * radius : extent + span
    if (width / 2 - Math.abs(center.x) < margin || height / 2 - Math.abs(center.y) < margin
      || fort.walls.some(w => overlaps(w, fort.gate.x, fort.gate.y, radius))
      || (moat && overlapsWater(moat, fort.gate.x, moat.bridge.bottom, radius))) {
      throw new RangeError('Fort requires a clear gate and drawing space on every side')
    }
  }
  for (const [i, { x, y, creature }] of guards.entries()) {
    if (fort?.walls.some(w => overlaps(w, x, y, creature.body.radius))
      || (moat && overlapsWater(moat, x, y, creature.body.radius))) {
      throw new RangeError(`Guard ${i} overlaps a wall or water`)
    }
    const space = creature.body.radius + 6 * radius
    const edgeX = width / 2 - Math.abs(x)
    const edgeY = height / 2 - Math.abs(y)
    if (!(edgeX >= space && edgeY >= space && edgeY * projection + keepOverhang >= creature.appearance.height + 16)) {
      throw new RangeError(`Guard ${i} at (${x}, ${y}) lacks map clearance`)
    }
    for (const b of buildings) {
      if (Math.hypot(b.x - x, b.y - y) < towerRadius + space) throw new RangeError(`Guard ${i} crowds a keep`)
    }
    for (let j = 0; j < i; j++) {
      const other = guards[j]
      if (Math.hypot(other.x - x, other.y - y) < other.creature.body.radius + space) {
        throw new RangeError(`Guards ${i} and ${j} lack surrounding space`)
      }
    }
  }
}

function strongholdFor(number: number, main: boolean, roll: Roll): Stronghold {
  if (number < 3) return 'hut'
  if (number < 5) return 'manor'
  return main ? 'keep' : (['manor', 'abbey', 'keep'] as const)[roll(3)]
}

function materialHp(hits: number, material: MaterialId): number {
  const { hpScale } = materialFor(material)
  const hp = Math.round(hits * hpScale) * baseDamage
  if (!Number.isSafeInteger(hp) || hp < 1) {
    throw new RangeError(`Invalid HP ${hp} for material ${material} from ${hits} hits at scale ${hpScale}, expected a positive safe integer`)
  }
  return hp
}

function settle({ x, y, hits }: Point & { hits: number }, kind: Stronghold, number: number): Building {
  const spec = strongholds[kind]
  const material = materialAt(spec.materialSchedule, number)
  return { x, y, maxHp: materialHp(hits * spec.durability, material), kind, garrison: spec.garrison, material }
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
  const settings = resolveSettings(number, roll)
  const { count, wallHp, bombardCount } = settings
  const { width, height, rows, buildings: plots } = layout(settings, roll)
  const start = roll(count)
  const buildings = plots.map((plot, i) => {
    const kind = strongholdFor(number, i === start, roll)
    const village = number > 10 && number % 5 === 1 && i === (start + 1) % count
    return settle(plot, village ? 'hut' : kind, number)
  })
  const gate = roll(2) ? span : -span
  const full = number === 10 || (number > 10 && roll(2))
  const dryLeft = number === 7 ? gate > 0 : roll(2)
  const moat = full ? 'full' : dryLeft ? 'left' : 'right'
  const rampartMaterial = materialAt(fortifications.rampart.materialSchedule, number)
  const fort: Level['fort'] = wallHp ? {
    ...enclose(buildings[start], start, gate, materialHp(Math.floor(wallHp), rampartMaterial)),
    ...(settings.moat && { moat }),
    garrison: fortifications.rampart.garrison,
    materials: { rampart: rampartMaterial, gate: materialAt(fortifications.gate.materialSchedule, number) },
  } : undefined
  const { race, biome, bearings } = setting ?? settingFor(seed, number)
  const supportSites = supports(number, settings, roll).filter(kind => kind !== 'barracks' || recruitAt(kind, number, race) !== undefined)
  const towers = sites(rows, bombardCount, supportSites, start, roll)
  const guards = posts(race, number, buildings, towers, fort, start, settings, roll)
  const layoutBounds = { seed, version: 14, number, race, biome, width, height, buildings, towers, guards, ...(fort && { fort }) }
  validate(layoutBounds)
  const align = (n: number) => Math.ceil(n / (2 * tile)) * (2 * tile)
  const open = {
    ...layoutBounds,
    width: count === 1 ? 768 : align(width + 432),
    height: count === 1 ? 528 : align(height + 240),
  }
  for (const [i, tower] of towers.entries()) {
    if (tower.kind === 'barracks' || recruitAt(tower.kind, number, race) === undefined) continue
    const reserve = recruitPost(open, tower, i)
    if (!reserve) throw new RangeError(`Tower ${i} at (${tower.x}, ${tower.y}) lacks a reserve post`)
    guards.push(reserve)
  }
  const housing = Array.from({ length: settings.houseCount }, (): Outpost => roll(3) ? 'house' : 'mill')
  const district = random(seed ^ Math.imul(number, 0x4a2d9d65))
  const specialist = (['menagerie', 'aviary', 'stables'] as const).find(kind =>
    recruitAt(kind, number, race) !== undefined && district(outposts[kind].placementOdds) === 0)
  const kinds: Outpost[] = [
    ...(specialist && housing.length ? [specialist] : []),
    ...Array<Outpost>(settings.watchCount).fill('watchtower'),
    ...Array<Outpost>(settings.hospitalCount).fill('hospital'),
    ...housing.slice(specialist ? 1 : 0),
  ]
  const placed = outskirts(open, kinds, start, roll)
  const level = {
    ...open,
    guards: placed.guards,
    towers: placed.towers.map(tower => {
      const spec = outpostSpec(tower.kind)
      const material = materialAt(spec.materialSchedule, number)
      return { ...tower, maxHp: materialHp(tower.maxHp / baseDamage, material), garrison: spec.garrison, material }
    }),
  }
  const terrain = landscape(level, roll, bearings)
  const settled = { ...level, terrain }
  return { ...settled, guards: assignPatrols(settled), terrain: { ...terrain, plots: productionPlots(settled) } }
}
