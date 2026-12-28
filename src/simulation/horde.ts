import { createArchery } from './archery.ts'
import { createBattery } from './bombard.ts'
import { abilities as skills, baseRanks, blockPercent, cooldown, duration, trainUnit, type Spell } from '../progression.ts'
import { outposts } from '../content/buildings.ts'
import { materialFor } from '../content/materials.ts'
import { baseDamage, defenderUnit, faction, infantry, troop, type BattleUnit, type Faction } from '../content/creatures.ts'
import { canAttack, unitCatalogs, type Power, type UnitCatalog, type UnitSlot } from '../content/units.ts'
import { actionFrame, choosePower, createPowers, noTarget, powerCycle, pursuitRange, recordRelease, retreating, searchPowers, windingUp, type PowerCycle } from './powers.ts'
import {
  crossingTicks, damageTicks, deathPoseStride, deathStride, deathTicks, effectTicks, eraserRadius, isVictory, maxDeaths, passingPosition, powerImpactTicks, radius, siteMaterial, siteSpec, stepMs, stride, troopSpacing, unitElevation, vanishTicks,
  type CombatEffect, type Damage, type Erasure, type GameSnapshot, type GuardSnapshot, type Heal, type Level, type Point, type PowerImpact, type Repair,
} from '../world.ts'
import { crossesWater, overlapsWater, protectedGround, span, thickness } from '../fort.ts'
import { distanceToSegmentSquared, obstruction } from '../terrain.ts'
import { blockedLanding, landingSearch, navigation, retreatAxis, type ActionRange, type Landing } from './navigation.ts'
import { createSiege } from './siege.ts'
import type { SpawnPoint } from './stroke.ts'
import { createGrid } from './grid.ts'
import { advanceGuards, createGuards, turns, type AllyFilter, type GuardActions } from './guards.ts'
import { createPerimeter } from './perimeter.ts'
import { healGuards, repairAllowance, repairBuildings, repairInterval, supportingTower } from './support.ts'

// Infantry count consecutive blocked checks. Archers remember when to keep backing up.
const retreat = -1
const blockedChecks = 3
const allyNotice = 150
const rankOffsets = [0, troopSpacing / 2, -troopSpacing / 2]

export function createHorde(level: Level, sessionId: number, catalog?: UnitCatalog) {
  const ranks = level.upgrades ?? baseRanks
  const block = blockPercent(ranks.shields)
  const playerRace = level.playerRace ?? 'humans'
  const { order, opening } = catalog ?? unitCatalogs[playerRace]
  if (catalog && catalog.race !== playerRace) throw new RangeError(`Cannot deploy ${catalog.race} units for ${playerRace}`)
  const infantryLine = new Set(order.filter(spec => spec.line === 'infantry').map(({ slot }) => slot))
  const playerSpecs: Partial<Record<UnitSlot, BattleUnit>> = {}
  for (const spec of order) {
    const id = spec.slot
    const stats = level.playerRace || id === troop.infantry || id === troop.archer ? trainUnit(spec, ranks) : spec
    playerSpecs[id] = { ...stats, id, race: playerRace, faction: faction.player }
  }
  if (level.roster?.some(slot => !playerSpecs[slot])) throw new RangeError(`The battle roster has an unknown ${playerRace} unit slot`)
  const settlementSpecs = level.guards.map(({ creature }) => defenderUnit(creature, level.race ?? 'humans'))
  const unitSpecs = { player: playerSpecs, settlement: settlementSpecs }
  let shieldCharge = 0
  const { fort, roster, abilities } = level
  const shieldWall = abilities?.has('shieldWall')
  const lastBlast = abilities?.has('lastBlast')
  const fire = abilities?.has('fireArrows') && skills.fireArrows
  const multishot = abilities?.has('multishot')
  const siegeDamage = abilities?.has('siegecraft') ? 1.5 : 1
  const guardDamage = abilities?.has('deadeye') ? 2 : 1
  const castAt: Partial<Record<Spell, number>> = {}
  const buildings = [...level.buildings, ...level.towers]
  const nav = navigation(level, ground, visible)
  const { approach, reachableApproach, pace, flightLanding, dryLanding, clearLandings, clear: clearTerrain } = nav
  const siege = fort && createSiege(fort, buildings[fort.keep], level, nav, () => {
    clearLandings()
    invalidateSiteRoutes()
  })
  if (siege?.moat) {
    for (const [i, home] of level.guards.entries()) {
      if (siege.blocked(home.x, home.y, home.creature.body.radius)) {
        throw new RangeError(`Guard ${i} at (${home.x}, ${home.y}) overlaps the fort or moat`)
      }
    }
  }
  const wallHp = siege?.hp ?? []
  const hp = buildings.map(b => b.maxHp)
  const repairBudget = buildings.map(repairAllowance)
  const burning = buildings.map(() => 0)
  const nextBurn = buildings.map(() => 0)
  const burnStats = fire ? buildings.map((_, i) => {
    const { ignition } = materialFor(siteMaterial(level, i))
    if (!ignition) return undefined
    return {
      duration: Math.max(1, Math.round(fire.pulses * ignition.pulseScale)) * fire.interval,
      damage: fire.damage * ignition.damageScale,
    }
  }) : []
  let repairs: Repair[] = []
  let heals: Heal[] = []
  let maxRadius: number = radius
  const otherBodies = new Map<number, number>()
  const grid = createGrid({
    radiusAt: i => specAt(i).body.radius,
    maxRadius: () => maxRadius,
    standardOnly: () => otherBodies.size === 0,
  })
  const guardState = createGuards(level, hp, grid, clearOfEnemies)
  const { guards, deploy, fallen, training } = guardState
  const healingBudget = settlementSpecs.map(spec => spec.body.maxHp)
  const objectives = [...buildings, ...guards]
  const sizes = [
    ...buildings.map((_, i) => siteSpec(level, i).radius),
    ...level.guards.map(g => g.creature.body.radius),
  ]
  const siteRoutes = nav.routesAround({
    blocked: (x, y, size) => !!siege?.blocked(x, y, size) || !clearSites(x, y, { x, y }, size),
    clear: (x, y, goal, size) => (!siege || siege.clearPath(x, y, goal, size)) && clearSites(x, y, goal, size),
    visible,
  })
  const siegeSiteRoutes = siege?.routesAround(clearSites, siteRoutes)
  const mixedApproach = (siegeSiteRoutes ?? siteRoutes).reachableApproach

  function invalidateSiteRoutes(): void {
    siteRoutes.invalidate()
    siegeSiteRoutes?.invalidate()
  }

  const battery = createBattery(level, grid)
  const archery = createArchery(level, hp, wallHp, grid, i => {
    const spec = specAt(i)
    return !level.playerRace && (spec.id === troop.infantry || spec.id === troop.archer)
      ? infantry.body.speed : spec.body.speed
  })
  const perimeters = sizes.map(size => createPerimeter(size + radius + infantry.attacks[0].trigger))
  const erasures: Erasure[] = []
  const effects: CombatEffect[] = []
  const damageEvents: Damage[] = []
  const deaths = new Float64Array(maxDeaths * deathStride)
  const deathUnits = new Int32Array(maxDeaths)
  const deathPoses = new Float32Array(maxDeaths * deathPoseStride)
  let deathLength = 0
  let units = new Float32Array(256 * stride)
  let targets = new Int32Array(units.length / stride)
  let movement = new Int8Array(targets.length)
  const mixedPowers = new Map<number, PowerCycle>()
  let health = new Float32Array(targets.length)
  let shields = new Uint8Array(targets.length)
  // Only troops targeted by a creature need a handle across dense slot swaps.
  let handles = new Int32Array(targets.length)
  const tracked = new Map<number, number>()
  let nextHandle = noTarget
  const airborne = new Set<number>()
  const landings = new Map<number, Landing>()
  const unitHeals: NonNullable<GameSnapshot['unitHeals']>[number][] = []
  let powerImpacts: PowerImpact[] | undefined
  const recordImpact = (impact: PowerImpact): void => { (powerImpacts ??= []).push(impact) }
  const powers = createPowers(alive, sizeOf, reserveBirth, hit, heal, sweep)
  const spawnReadyAt: Partial<Record<UnitSlot, number>> = {}
  let selected: UnitSlot | undefined = roster ? roster[0] : level.playerRace ? opening.starter : troop.infantry
  let count = 0
  let tick = 0
  let hits = 0
  const impacts = { bladeStone: 0, bladeArmor: 0, arrowStone: 0, arrowArmor: 0, slam: 0, blast: 0, breach: 0, collapse: 0 }
  let casualties = 0
  let rosterRevision = 0
  let cleared = isVictory({ hp, guards })

  function cast(spell: Spell): void {
    if (cleared || !level.spells?.has(spell)) return
    const last = castAt[spell]
    if (last === undefined || (tick - last) * stepMs >= cooldown * 1000) castAt[spell] = tick
  }

  function active(spell: Spell): boolean {
    const start = castAt[spell]
    return start !== undefined && tick - start <= Math.round(duration * 1000 / stepMs)
  }

  function enemyHp(k: number): number {
    if (k >= objectives.length) return wallHp[k - objectives.length]
    return k < buildings.length ? hp[k] : guards[k - buildings.length].hp
  }

  function visible(from: Point, x: number, y: number): boolean {
    return !siege || !hp[fort!.keep] || siege.visible(from, x, y)
  }

  function specAt(i: number): BattleUnit {
    return playerSpecs[units[i + 5] as UnitSlot]!
  }

  function track(i: number): number {
    const slot = i / stride
    if (!handles[slot]) {
      handles[slot] = --nextHandle
      tracked.set(nextHandle, i)
    }
    return handles[slot]
  }

  function alive(target: number): boolean {
    return target >= 0 ? enemyHp(target) > 0 : tracked.has(target)
  }

  function point(target: number): Point | undefined {
    if (!alive(target)) return
    if (target >= 0) return objectives[target] ?? fort?.walls[target - objectives.length]
    const i = tracked.get(target)!
    return { x: units[i], y: units[i + 1] }
  }

  function sizeOf(target: number): number {
    if (target >= 0) return target < objectives.length ? sizes[target] : thickness / 2
    return specAt(tracked.get(target)!).body.radius
  }

  function reserveBirth(target: number): number | undefined {
    const index = target - buildings.length
    return level.guards[index]?.reserveFor === undefined ? undefined : guards[index].spawnedAt
  }

  function wounded(target: number): boolean {
    if (target >= buildings.length) {
      const index = target - buildings.length
      return healingBudget[index] > 0 && guards[index].hp < settlementSpecs[index].body.maxHp
    }
    const i = tracked.get(target)!
    return health[i / stride] < specAt(i).body.maxHp
  }

  function reach(spec: BattleUnit, power: Power, target: number): number {
    return power.trigger + (power.shape === 'arrow' && target >= 0 && target < buildings.length ? spec.structureRangeBonus ?? 0 : 0)
  }

  function nearestObjective(x: number, y: number, spec: BattleUnit, power: Power, accept?: (target: number) => boolean): number {
    let building = noTarget, guard = noTarget
    let buildingDistance = Infinity, guardDistance = Infinity, guardGap = Infinity
    for (let k = 0; k < objectives.length; k++) {
      if (!enemyHp(k)) continue
      const dx = objectives[k].x - x
      const dy = objectives[k].y - y
      const squared = dx * dx + dy * dy
      if (k < buildings.length) {
        if (squared < buildingDistance && (k === fort?.keep || visible(buildings[k], x, y)) && (!accept || accept(k))) {
          buildingDistance = squared
          building = k
        }
      } else {
        const gap = Math.sqrt(squared) - sizes[k]
        if (gap < guardGap && visible(guards[k - buildings.length], x, y) && (!accept || accept(k))) {
          guardDistance = squared
          guardGap = gap
          guard = k
        }
      }
    }
    if (building < 0 || guard < 0) return Math.max(building, guard)
    if (guardGap <= spec.body.radius + reach(spec, power, guard)) return guard
    if (guardDistance > 96 ** 2) return building
    return buildingDistance <= (sizes[building] + spec.body.radius + reach(spec, power, building)) ** 2 ? building : guard
  }

  function nearestAlly(i: number, x: number, y: number, accept?: AllyFilter, candidates?: readonly number[]): number {
    let best = Infinity, target = -1
    for (const j of candidates ?? grid.within(units, x, y, allyNotice)) {
      if (i === j) continue
      const ally = specAt(j)
      const hurt = health[j / stride] < ally.body.maxHp
      const distance = (x - units[j]) ** 2 + (y - units[j + 1]) ** 2
      const score = distance + (hurt ? 0 : allyNotice ** 2)
      if (score >= best || (accept ? !accept(units[j], units[j + 1], ally.body.radius, hurt) : !hurt && !canAttack(ally.powers))) continue
      target = j
      best = score
    }
    return target < 0 ? noTarget : track(target)
  }

  function guardAlly(self: number, x: number, y: number, accept?: AllyFilter): number {
    let best = Infinity, target = noTarget
    for (let k = 0; k < guards.length; k++) {
      const guard = guards[k]
      if (self === k || !guard.hp || !healingBudget[k]) continue
      const hurt = wounded(buildings.length + k)
      const { powers, body } = settlementSpecs[k]
      const distance = (x - guard.x) ** 2 + (y - guard.y) ** 2
      const score = distance + (hurt ? 0 : allyNotice ** 2)
      if (distance > allyNotice ** 2 || score >= best || (accept ? !accept(guard.x, guard.y, body.radius, hurt) : !hurt && !canAttack(powers))) continue
      target = buildings.length + k
      best = score
    }
    return target
  }

  function chooseTarget(x: number, y: number, spec: BattleUnit, power: Power): number {
    const target = nearestObjective(x, y, spec, power)
    return target === fort?.keep ? wallAhead(x, y, spec, power) : target
  }

  function wallAhead(x: number, y: number, spec: BattleUnit, power: Power): number {
    const keep = fort!.keep
    if (power.shape !== 'single' || spec.movement.kind === 'flight' || !hp[keep]) return keep
    const section = siege!.sectionAhead(x, y, spec.body.radius)
    return section < 0 ? keep : objectives.length + section
  }

  function aimAt(target: number, x: number, y: number): Point | undefined {
    const goal = point(target)
    const wall = fort?.walls[target - objectives.length]
    if (!goal || !wall) return goal
    return wall.vertical
      ? { x: wall.x, y: Math.max(wall.y - span / 2, Math.min(wall.y + span / 2, y)) }
      : { x: Math.max(wall.x - span / 2, Math.min(wall.x + span / 2, x)), y: wall.y }
  }

  function ground(x: number, y: number, size: number): boolean {
    return !obstruction(level, x, y, size) && !siege?.blocked(x, y, size)
  }

  function clearObjectives(x: number, y: number, size: number, self: GuardSnapshot | null): boolean {
    for (let k = 0; k < objectives.length; k++) {
      const enemy = objectives[k]
      if (self === enemy || !enemyHp(k)) continue
      const dx = enemy.x - x
      const dy = enemy.y - y
      const contact = size + sizes[k]
      if (dx * dx + dy * dy < contact * contact) return false
    }
    return true
  }

  function clearOfEnemies(x: number, y: number, size: number, self: GuardSnapshot | null): boolean {
    return ground(x, y, size) && !(self?.hp && siege?.moat && crossesWater(siege.moat, self.x, self.y, x, y, size))
      && clearObjectives(x, y, size, self)
  }

  function attackApproach(x: number, y: number, goal: Point, size: number, range: ActionRange | undefined): Point {
    const waypoint = approach(x, y, goal, size, range)
    return siege?.approach(x, y, goal, size, range, waypoint) ?? waypoint
  }

  function clearSites(x: number, y: number, goal: Point, size: number): boolean {
    const start = { x, y }
    return buildings.every((site, i) => !hp[i] || distanceToSegmentSquared(site, start, goal) >= (size + sizes[i]) ** 2)
  }

  function flightStep(x: number, y: number, size: number): boolean {
    return Math.abs(x) + size <= level.width / 2 && Math.abs(y) + size <= level.height / 2
  }

  function spawn(sample: SpawnPoint): void {
    if (cleared || selected === undefined) return
    const spec = playerSpecs[selected]!
    const cooldown = spec.spawnCooldownTicks
    if (cooldown && tick < (spawnReadyAt[selected] ?? 0)) return
    const x = Math.fround(sample.x)
    const y = Math.fround(sample.y)
    const size = spec.body.radius
    if (fort && hp[fort.keep] && protectedGround(level, x, y, size)) return
    if (grid.blocker(units, x, y, -1, size) >= 0 || !clearOfEnemies(x, y, size, null)) return
    if (size !== radius) {
      otherBodies.set(size, (otherBodies.get(size) ?? 0) + 1)
      maxRadius = Math.max(maxRadius, size)
    }
    const i = count * stride
    if (i === units.length) {
      const grown = new Float32Array(units.length * 2)
      grown.set(units)
      units = grown
      const next = new Int32Array(units.length / stride)
      next.set(targets)
      targets = next
      const nextHandles = new Int32Array(next.length)
      nextHandles.set(handles)
      handles = nextHandles
      const nextMovement = new Int8Array(next.length)
      nextMovement.set(movement)
      movement = nextMovement
      const nextHealth = new Float32Array(next.length)
      nextHealth.set(health)
      health = nextHealth
      const nextShields = new Uint8Array(next.length)
      nextShields.set(shields)
      shields = nextShields
    }
    grid.insert(units, i, x, y)
    if (sample.reserve) effects.push({ kind: 'reserves', x, y, tick })
    units[i + 5] = selected
    movement[count] = 0
    health[count] = spec.body.maxHp
    shields[count] = shieldWall && infantryLine.has(selected) ? 1 : 0
    if (spec.powers.length > 1) mixedPowers.set(i, powerCycle(spec.powers))
    const k = spec.powers.length > 1 ? noTarget : spec.powers[0].shape === 'heal' ? nearestAlly(i, x, y) : chooseTarget(x, y, spec, spec.powers[0])
    targets[count] = k
    const target = point(k)
    units[i + 2] = target ? Math.atan2(target.y - y, target.x - x) : 0
    units[i + 3] = (count * 5) % 12
    units[i + 4] = -1
    count++
    if (cooldown) spawnReadyAt[selected] = tick + cooldown
  }

  function recordDeath({ x, y, facing }: Point & { facing: number }, faction: Faction, unit: number, elevation: number, blast: boolean): void {
    if (deathLength === deaths.length) {
      deaths.copyWithin(0, deathStride)
      deathUnits.copyWithin(0, 1)
      deathPoses.copyWithin(0, deathPoseStride)
      deathLength -= deathStride
    }
    deaths[deathLength] = x
    deaths[deathLength + 1] = y
    deaths[deathLength + 2] = faction
    deaths[deathLength + 3] = tick
    deaths[deathLength + 4] = Number(blast)
    const index = deathLength / deathStride
    deathUnits[index] = unit
    deathPoses[index * deathPoseStride] = facing
    deathPoses[index * deathPoseStride + 1] = elevation
    deathLength += deathStride
  }

  function removalPose(i: number): Point & { facing: number } {
    const facing = units[i + 2]
    return units[i + 4] < -1
      ? { x: passingPosition(units, i, 0, tick), y: passingPosition(units, i, 1, tick), facing }
      : { x: units[i], y: units[i + 1], facing }
  }

  function hurt(i: number, damage: number): void {
    if (active('aegis')) return
    const index = i / stride
    const spec = specAt(i)
    const infantry = infantryLine.has(spec.id)
    if (block && infantry) {
      shieldCharge += block
      if (shieldCharge >= 100) {
        shieldCharge -= 100
        effects.push({ kind: 'shields', x: units[i], y: units[i + 1], tick })
        return
      }
    }
    const life = health[index]
    const saved = shields[index] && damage >= life
    health[index] = saved ? baseDamage : Math.max(0, life - damage)
    const amount = life - health[index]
    if (amount > 0) damageEvents.push({ kind: 'incoming', x: units[i], y: units[i + 1], tick, amount })
    if (saved) {
      shields[index] = 0
      effects.push({ kind: 'shieldWall', x: units[i], y: units[i + 1], tick })
      return
    }
    if (health[index] > 0) return
    casualties++
    const blast = !!lastBlast && infantry
    recordDeath(removalPose(i), faction.player, spec.id,
      unitElevation(spec.movement, airborne.has(i)), blast)
    if (blast) {
      impacts.blast++
      const x = units[i], y = units[i + 1]
      for (let k = 0; k < objectives.length; k++) {
        const enemy = objectives[k]
        const dx = enemy.x - x, dy = enemy.y - y
        const squared = dx * dx + dy * dy
        if (enemyHp(k) && squared <= (sizes[k] + skills.lastBlast.radius) ** 2 && visible(enemy, x, y)) {
          const edge = sizes[k] / Math.sqrt(squared)
          strike(k, skills.lastBlast.damage, 'blast', enemy.x - dx * edge, enemy.y - dy * edge)
        }
      }
    }
    remove(i)
  }

  function erase({ x, y }: Point): void {
    if (cleared) return
    const nearby = grid.within(units, x, y, eraserRadius)
    nearby.sort((a, b) => b - a)
    for (const i of nearby) {
      const spec = specAt(i)
      const elevation = unitElevation(spec.movement, airborne.has(i))
      const pose = { ...removalPose(i), kind: spec.id, tick }
      erasures.push(elevation ? { ...pose, elevation } : pose)
      remove(i)
    }
  }

  function remove(i: number): void {
    rosterRevision++
    const index = i / stride
    const last = --count * stride
    grid.compact(units, i, last)
    const size = specAt(i).body.radius
    if (size !== radius) {
      const remaining = otherBodies.get(size)! - 1
      if (remaining) otherBodies.set(size, remaining)
      else {
        otherBodies.delete(size)
        if (size === maxRadius) maxRadius = Math.max(radius, ...otherBodies.keys())
      }
    }
    if (handles[index]) tracked.delete(handles[index])
    airborne.delete(i)
    landings.delete(i)
    mixedPowers.delete(i)
    if (last !== i) {
      units.copyWithin(i, last, last + stride)
      targets[index] = targets[count]
      movement[index] = movement[count]
      health[index] = health[count]
      shields[index] = shields[count]
      handles[index] = handles[count]
      if (handles[index]) tracked.set(handles[index], i)
      if (airborne.delete(last)) airborne.add(i)
      const cycle = mixedPowers.get(last)
      if (cycle) {
        mixedPowers.set(i, cycle)
        mixedPowers.delete(last)
      }
      const landing = landings.get(last)
      if (landing) {
        landings.set(i, landing)
        landings.delete(last)
      }
    }
    handles[count] = 0
    units.fill(0, last, last + stride)
  }

  function strike(k: number, damage: number, kind: Exclude<Damage['kind'], 'incoming' | 'sappers'>, x: number, y: number): void {
    const applied = Math.max(1, Math.round(damage))
    const loss = Math.min(enemyHp(k), applied)
    hits++
    damageEvents.push({ kind, x, y, tick, amount: loss })
    if (k >= objectives.length) {
      siege!.damage(k - objectives.length, loss, ({ x, y }, amount) => {
        effects.push({ kind: 'sappers', x, y, tick })
        damageEvents.push({ kind: 'sappers', x, y, tick, amount })
      })
      if (!enemyHp(k)) impacts.breach++
      return
    }
    if (k < buildings.length) {
      hp[k] -= loss
      if (!hp[k]) {
        burning[k] = 0
        impacts.collapse++
        if (k === fort?.keep) siege!.collapse()
        else invalidateSiteRoutes()
      }
    } else {
      const index = k - buildings.length
      const g = guards[index]
      g.hp -= loss
      if (!g.hp) {
        const spec = settlementSpecs[index]
        recordDeath(g, faction.enemy, index, unitElevation(spec.movement, g.airborne), false)
        fallen(index, tick)
        healingBudget[index] = spec.body.maxHp
      }
    }
    if (!enemyHp(k)) cleared = isVictory({ hp, guards })
  }

  function movingPower(i: number, spec: BattleUnit): Power {
    return spec.powers.length === 1 ? spec.powers[0] : spec.powers[mixedPowers.get(i)!.index]
  }

  function tryPass(i: number, j: number, dx: number, dy: number, speed: number): boolean {
    const index = i / stride
    const checks = movement[index] + 1
    movement[index] = 0
    const size = specAt(i).body.radius
    const other = specAt(j)
    const power = movingPower(j, other)
    if (other.body.radius !== size || power.shape !== 'arrow' || airborne.has(j) || units[j + 4] < -1
      || (other.powers.length > 1 && windingUp(power, units[j + 4]))) return false
    // At an intact wall the archers ahead are looking for an opening and cannot fire.
    if (targets[index] < objectives.length && units[j + 4] === -1 && movement[j / stride] !== retreat) return false
    const x = units[i], y = units[i + 1]
    const across = units[j] - x, down = units[j + 1] - y
    if (across * dx + down * dy <= size * speed) return false
    if (checks < blockedChecks) {
      movement[index] = checks
      return false
    }
    const midX = x + across / 2, midY = y + down / 2
    const diameter = Math.hypot(across, down)
    // The pair traces opposite semicircles around the midpoint.
    if (obstruction(level, midX, midY, size + diameter / 2)) return false
    if (siege?.moat && overlapsWater(siege.moat, midX, midY, size + diameter / 2)) return false
    if (!visible({ x, y }, units[j], units[j + 1]) || !clearOfEnemies(midX, midY, size, null)) return false

    // Both footprints are equal. Exchange occupied slots without opening a gap for a third unit.
    grid.move(units, i, units[j], units[j + 1])
    grid.move(units, j, x, y)
    units[i + 2] = Math.atan2(down, across)
    units[j + 2] = Math.atan2(-down, -across)
    units[i + 3] = units[j + 3] = diameter
    units[i + 4] = units[j + 4] = -1 - tick
    return true
  }

  function hit(target: number, damage: number, kind: 'melee' | 'arrow', x: number, y: number, flaming: boolean): void {
    if (target < 0) {
      impacts[kind === 'arrow' ? 'arrowArmor' : 'bladeArmor']++
      hurt(tracked.get(target)!, damage)
      return
    }
    const structure = target < buildings.length || target >= objectives.length
    if (kind === 'arrow') impacts[structure ? 'arrowStone' : 'arrowArmor']++
    else impacts[structure ? 'bladeStone' : 'bladeArmor']++
    const bonus = target >= objectives.length ? 1 : structure ? siegeDamage : kind === 'arrow' ? guardDamage : 1
    strike(target, damage * bonus * (active('fury') ? 2 : 1), kind, x, y)
    const burn = flaming && burnStats[target]
    if (burn && fire && hp[target]) {
      if (!burning[target]) nextBurn[target] = tick + fire.interval
      burning[target] = burn.duration
    }
  }

  function heal(target: number, amount: number): void {
    const goal = point(target)!
    if (target < 0) {
      const i = tracked.get(target)!
      const slot = i / stride
      amount = Math.min(amount, specAt(i).body.maxHp - health[slot])
      health[slot] += amount
    } else {
      amount = restoreDefender(target - buildings.length, amount)
    }
    if (amount > 0) unitHeals.push({ x: goal.x, y: goal.y, amount, tick, faction: target < 0 ? faction.player : faction.enemy })
  }

  function restoreDefender(index: number, amount: number): number {
    const guard = guards[index]
    const restored = Math.min(amount, settlementSpecs[index].body.maxHp - guard.hp, healingBudget[index])
    guard.hp += restored
    healingBudget[index] -= restored
    return restored
  }

  function sweep(owner: Faction, x: number, y: number, center: Point, range: number, damage: number, edge?: 'body'): void {
    impacts.slam++
    if (owner === faction.enemy) {
      const reach = edge === 'body' ? range : range - radius
      const victims = grid.within(units, center.x, center.y, reach, 'body').sort((a, b) => b - a)
      const source = { x, y }
      for (const i of victims) {
        if (visible(source, units[i], units[i + 1])) hurt(i, damage)
      }
      return
    }
    for (let k = 0; k < objectives.length; k++) {
      const goal = objectives[k]
      if (enemyHp(k) && (center.x - goal.x) ** 2 + (center.y - goal.y) ** 2 <= (range + sizes[k]) ** 2 && visible(goal, x, y)) {
        hit(k, damage, 'melee', goal.x, goal.y, false)
      }
    }
  }

  function secondShot(x: number, y: number, first: number, spec: BattleUnit, bow: Extract<Power, { shape: 'arrow' }>): void {
    for (let k = 0; k < objectives.length; k++) {
      if (k === first || !enemyHp(k)) continue
      const goal = objectives[k]
      const gap = Math.hypot(goal.x - x, goal.y - y) - sizes[k] - spec.body.radius
      if (gap < bow.minRange || gap > reach(spec, bow, k) || !visible(goal, x, y)) continue
      powers.apply(faction.player, bow, x, y, 0, k, goal, tick, !!fire && k < buildings.length)
      return
    }
  }

  function clearPassage(x: number, y: number, dx: number, dy: number, length: number, footprint: number): boolean {
    // Cover the whole segment with overlapping discs, including the space between samples.
    const steps = Math.ceil(length / footprint)
    const size = footprint + length / (2 * steps)
    for (let step = 0; step < steps; step++) {
      const t = (step + 0.5) / steps
      const px = x + dx * t, py = y + dy * t
      if (!clearOfEnemies(px, py, size, null)) return false
      for (const k of grid.within(units, px, py, size, 'body')) {
        if (movingPower(k, specAt(k)).shape !== 'arrow' || movement[k / stride] === retreat) return false
      }
    }
    return true
  }

  function joinRank(i: number, j: number, target: number, range: number, bow: Extract<Power, { shape: 'arrow' }>): boolean {
    const radius = specAt(i).body.radius
    const other = specAt(j)
    if (other.body.radius !== radius || movingPower(j, other).shape !== 'arrow' || units[j + 4] < 0 || targets[j / stride] !== target) return false
    const goal = objectives[target]
    const spacing = 2 * radius + (troopSpacing - 2 * infantry.body.radius)
    const x = units[i], y = units[i + 1]
    const tx = goal.x - units[j], ty = goal.y - units[j + 1]
    const distance = Math.hypot(tx, ty)
    const ux = tx / distance, uy = ty / distance
    if ((units[j] - x) * ux + (units[j + 1] - y) * uy < radius) return false

    for (let row = 1; row <= 3; row++) {
      const forward = row * spacing
      for (const offset of rankOffsets) {
        const nx = Math.fround(units[j] + ux * forward - uy * offset * spacing / troopSpacing)
        const ny = Math.fround(units[j + 1] + uy * forward + ux * offset * spacing / troopSpacing)
        if (grid.blocker(units, nx, ny, i, radius) >= 0) continue
        const gap = Math.hypot(goal.x - nx, goal.y - ny) - sizes[target] - radius
        if (gap < bow.resumeRange || gap > range || !visible(goal, nx, ny)) continue
        // Keep gates and single-section breaches available for the infantry queue.
        if (siege?.blocked(nx, ny, 2 * spacing)) continue
        if (Math.abs(nx) > level.width / 2 - radius || Math.abs(ny) > level.height / 2 - radius) continue
        const dx = nx - x, dy = ny - y
        const length = Math.hypot(dx, dy)
        if (!clearPassage(x, y, dx, dy, length, radius)) continue
        grid.move(units, i, nx, ny)
        units[i + 2] = Math.atan2(dy, dx)
        units[i + 3] = -length
        units[i + 4] = -1 - tick
        return true
      }
    }
    return false
  }

  const guardActions: GuardActions = {
    ground,
    clear: (x, y, size, self, flying) => flying
      ? flightStep(x, y, size) && clearObjectives(x, y, size, self)
      : clearTerrain(self.x, self.y, { x, y }, size) && (!siege || siege.clearPath(self.x, self.y, { x, y }, size))
        && clearObjectives(x, y, size, self),
    visible, track, handle: i => handles[i / stride], troopRadius: i => specAt(i).body.radius, ally: guardAlly, point, size: sizeOf, wounded, pace, flightLanding, dryLanding,
    approach: (x, y, goal, size, range) => {
      const waypoint = attackApproach(x, y, goal, size, range)
      if (!level.terrain || clearSites(x, y, waypoint, size)) return waypoint
      return siteRoutes.reachableApproach(x, y, goal, size, range)
    },
    reachable: mixedApproach,
    apply: (index, power, target, goal) => {
      const { x, y, facing } = guards[index]
      const legacy = !('id' in level.guards[index].creature)
      const boosted = power.shape !== 'heal' && supportingTower(level, hp, 'barracks', guards[index]) >= 0
      const attack = boosted ? { ...power, damage: Math.round(power.damage * outposts.barracks.support.scale) } : power
      powers.apply(faction.enemy, attack, x, y, facing, target, goal, tick, false, legacy ? undefined : 'body',
        settlementSpecs[index].powers.length > 1 ? recordImpact : undefined)
    },
  }

  function advanceMixed(i: number, spec: BattleUnit, cycle: PowerCycle): boolean {
    const x = units[i], y = units[i + 1], slot = i / stride
    const canAim = (power: Power, tx: number, ty: number, size: number, range: number, wall: boolean, backing: boolean) => {
      const gap = Math.hypot(tx - x, ty - y) - size - spec.body.radius
      return gap <= range && !retreating(power, gap, backing) && (wall || visible({ x: tx, y: ty }, x, y))
    }
    const canTarget = (power: Power, target: number, goal: Point, backing: boolean) =>
      canAim(power, goal.x, goal.y, sizeOf(target), reach(spec, power, target), target >= objectives.length, backing)
    const release = (power: Power, target: number, goal: Point | undefined) => {
      recordRelease(cycle, power, tick)
      if (power.shape === 'arrow' && multishot) secondShot(x, y, target, spec, power)
      const action = target >= objectives.length && power.shape === 'single' ? { ...power, damage: power.wallDamage } : power
      powers.apply(faction.player, action, x, y, units[i + 2], target, goal, tick, !!fire && target < buildings.length,
        undefined, recordImpact)
    }

    const current = spec.powers[cycle.index]
    const target = targets[slot]
    const frame = units[i + 4]
    const grounded = !airborne.has(i)
    if (windingUp(current, frame)) {
      const goal = aimAt(target, x, y)
      if (current.shape === 'forwardCircle' || (goal && canTarget(current, target, goal, false)
        && (current.shape !== 'heal' || wounded(target)))) {
        if (goal && current.shape !== 'forwardCircle') units[i + 2] = Math.atan2(goal.y - y, goal.x - x)
        if (++units[i + 4] === actionFrame(current)) release(current, target, goal)
        return true
      }
      units[i + 4] = -1
    }

    const search = searchPowers(cycle, slot + tick, current, frame)
    let allies: readonly number[] | undefined
    const radius = spec.body.radius
    const valid = (power: Power, target: number) => alive(target) && (power.shape !== 'heal' || wounded(target))
    const canStart = (power: Power, index: number, target: number) => {
      if (!grounded || !valid(power, target)) return false
      const backing = cycle.index === index && movement[slot] === retreat && targets[slot] === target
      return canTarget(power, target, aimAt(target, x, y)!, backing)
    }
    const choice = choosePower(cycle, spec.powers, tick, 0, search, (power, index) => {
      if (!grounded) return noTarget
      if (power.shape === 'heal') {
        return nearestAlly(i, x, y, (ax, ay, size, hurt) => hurt && canAim(power, ax, ay, size, power.trigger, false, false),
          allies ??= grid.within(units, x, y, allyNotice))
      }
      const keep = fort?.keep
      const wall = keep === undefined ? noTarget : wallAhead(x, y, spec, power)
      const objective = nearestObjective(x, y, spec, power, k => canStart(power, index, k === keep ? wall : k))
      return objective === keep ? wall : objective
    }, (power, index) => {
      if (power.shape === 'heal') {
        return nearestAlly(i, x, y, (ax, ay, size, hurt) => hurt && (spec.movement.kind === 'flight'
          || !!mixedApproach(x, y, { x: ax, y: ay }, radius,
            { range: pursuitRange(power, size + radius, power.trigger, Math.hypot(ax - x, ay - y), false) })),
          allies ??= grid.within(units, x, y, allyNotice))
      }
      const keep = fort?.keep
      const wall = keep === undefined ? noTarget : wallAhead(x, y, spec, power)
      const objective = nearestObjective(x, y, spec, power, k => {
        const candidate = k === keep ? wall : k
        if (spec.movement.kind === 'flight') return true
        const route = candidate >= objectives.length ? reachableApproach : mixedApproach
        const goal = aimAt(candidate, x, y)!
        const backing = cycle.index === index && movement[slot] === retreat && target === candidate
        const range = pursuitRange(power, sizeOf(candidate) + radius, reach(spec, power, candidate), Math.hypot(goal.x - x, goal.y - y), backing)
        return !!route(x, y, goal, radius, { range })
      })
      return objective === keep ? wall : objective
    }, valid, canStart)

    if (cycle.index !== choice.index || target !== choice.target) {
      cycle.index = choice.index
      targets[slot] = choice.target
      movement[slot] = 0
      units[i + 4] = -1
      if (choice.target !== noTarget && target !== choice.target) {
        landings.delete(i)
        cycle.landingSearch = landingSearch()
      }
    }
    const power = spec.powers[choice.index]
    if (choice.start) {
      const goal = aimAt(choice.target, x, y)!
      units[i + 2] = Math.atan2(goal.y - y, goal.x - x)
      if (units[i + 3] < 0) units[i + 3] = 0
      units[i + 4] = 0
      movement[slot] = 0
      if (actionFrame(power) === 0) release(power, choice.target, goal)
      return true
    }
    const goal = units[i + 4] >= 0 && aimAt(choice.target, x, y)
    if (goal && units[i + 4] + 1 < power.ticks && canTarget(power, choice.target, goal, false)) {
      units[i + 4]++
      return true
    }
    units[i + 4] = -1
    return false
  }

  function advance(): void {
    if (cleared) return
    tick++
    const haste = active('haste') ? 1.5 : 1
    let faded = 0
    while (faded < erasures.length && tick - erasures[faded].tick >= vanishTicks) faded++
    if (faded) erasures.splice(0, faded)
    let finished = 0
    while (finished < effects.length && tick - effects[finished].tick >= effectTicks) finished++
    if (finished) effects.splice(0, finished)
    if (powerImpacts?.length) {
      let visibleImpacts = 0
      for (const effect of powerImpacts) {
        if (tick - effect.tick < powerImpactTicks[effect.kind]) powerImpacts[visibleImpacts++] = effect
      }
      powerImpacts.length = visibleImpacts
    }
    let fadedHits = 0
    while (fadedHits < damageEvents.length && tick - damageEvents[fadedHits].tick >= damageTicks) fadedHits++
    if (fadedHits) damageEvents.splice(0, fadedHits)
    let expired = 0
    while (expired < deathLength && tick - deaths[expired + 3] >= deathTicks) expired += deathStride
    if (expired) {
      deaths.copyWithin(0, expired, deathLength)
      deathUnits.copyWithin(0, expired / deathStride, deathLength / deathStride)
      deathPoses.copyWithin(0, expired / deathStride * deathPoseStride, deathLength / deathStride * deathPoseStride)
      deathLength -= expired
    }
    let fadedHeals = 0
    while (fadedHeals < unitHeals.length && tick - unitHeals[fadedHeals].tick >= effectTicks) fadedHeals++
    if (fadedHeals) unitHeals.splice(0, fadedHeals)
    advanceGuards(level, hp, guardState, settlementSpecs, units, grid, guardActions, tick)
    const shells = battery.advance(tick, hp, units, hurt)
    impacts.blast += shells
    archery.advance(tick, units, hurt)
    if (fire) {
      for (let k = 0; k < burning.length; k++) {
        if (!burning[k]) continue
        burning[k]--
        if (tick === nextBurn[k]) {
          nextBurn[k] += fire.interval
          strike(k, burnStats[k]!.damage, 'fire', buildings[k].x, buildings[k].y)
        }
      }
    }
    powers.land(tick)
    if (cleared) return
    for (let k = 0; k < objectives.length; k++) {
      if (enemyHp(k)) perimeters[k].update(grid, units, objectives[k].x, objectives[k].y)
    }
    for (let i = 0; i < count * stride; i += stride) {
      const x = units[i]
      const y = units[i + 1]
      const index = i / stride
      if (units[i + 4] < -1) {
        if (tick + units[i + 4] + 1 < crossingTicks(units[i + 3])) continue
        units[i + 4] = -1
        units[i + 3] = 0
      }
      const spec = specAt(i)
      const { body, movement: travel, powers: unitPowers } = spec
      const mixed = unitPowers.length > 1 ? mixedPowers.get(i)! : undefined
      if (mixed && advanceMixed(i, spec, mixed)) {
        if (cleared) return
        continue
      }
      const attack = unitPowers[mixed?.index ?? 0]
      const radius = body.radius
      const flying = travel.kind === 'flight'
      const check = (index + tick) % 4 === 0
      let target = targets[index]
      if (!mixed) {
        if (attack.shape === 'heal' && units[i + 4] >= actionFrame(attack)) {
          if (++units[i + 4] === attack.ticks - 1) {
            units[i + 4] = -1
            targets[index] = nearestAlly(i, x, y)
          }
          continue
        }
        const watchGuards = attack.shape === 'arrow' && guards.length > 0
        if ((target !== noTarget && !alive(target)) || (check && (units[i + 4] < 0 || watchGuards || target >= objectives.length))) {
          const next = attack.shape === 'heal' ? nearestAlly(i, x, y) : chooseTarget(x, y, spec, attack)
          if (target !== next) {
            target = targets[index] = next
            if (flying) landings.delete(i)
            if (attack.shape !== 'forwardCircle' || units[i + 4] < 0) units[i + 4] = -1
            movement[index] = 0
          }
        }
        if (attack.shape === 'forwardCircle' && units[i + 4] >= 0) {
          const swing = ++units[i + 4]
          if (swing === actionFrame(attack)) {
            powers.apply(faction.player, attack, x, y, units[i + 2], target, undefined, tick, false)
            if (cleared) return
          }
          if (swing < attack.ticks - 1) continue
          units[i + 4] = -1
          continue
        }
      }
      const wall = fort?.walls[target - objectives.length]
      const goal = target >= 0 ? (wall ?? objectives[target]) : point(target)
      const inFlight = flying && airborne.has(i)
      const previousLanding = inFlight ? landings.get(i) : undefined
      let landing: Point | undefined
      if (!goal && inFlight && mixed?.takeoff) {
        const choice = dryLanding(x, y, mixed.takeoff, radius, tick, mixed.landingSearch, previousLanding,
          (nx, ny) => clearObjectives(nx, ny, radius, null) && grid.blocker(units, nx, ny, i, radius) < 0)
        if (choice) {
          landings.set(i, choice)
          landing = choice.point
        } else landings.delete(i)
      }
      const destination = goal ?? landing
      if (!destination) {
        units[i + 4] = -1
        if (units[i + 3] >= 0) units[i + 3] = -tick
        continue
      }
      let tx = destination.x - x, ty = destination.y - y
      if (wall) {
        if (wall.vertical) ty -= Math.max(-span / 2, Math.min(span / 2, ty))
        else tx -= Math.max(-span / 2, Math.min(span / 2, tx))
      }
      let distance = Math.sqrt(tx * tx + ty * ty)
      const perimeter = perimeters[target]
      const contact = goal ? sizeOf(target) + radius : 0
      const gap = distance - contact
      const backing = !inFlight && retreating(attack, gap, movement[index] === retreat)
      const range = reach(spec, attack, target)
      const legacyMelee = !mixed && !level.playerRace && spec.id === troop.infantry && attack.shape === 'single'
      if (goal && !inFlight && !backing && gap <= range && (wall || legacyMelee || visible(goal, x, y))) {
        movement[index] = 0
        units[i + 2] = Math.atan2(ty, tx)
        if (mixed || (attack.shape === 'heal' && units[i + 4] < 0 && !wounded(target))) {
          if (units[i + 3] >= 0) units[i + 3] = -tick
          continue
        }
        const start = spec.id === opening.frontline || spec.id === opening.ranged ? index % 6 : 0
        const swing = units[i + 4] < 0 ? start : (units[i + 4] + 1) % attack.ticks
        if (units[i + 3] < 0) units[i + 3] = 0
        units[i + 4] = swing
        if (swing === actionFrame(attack)) {
          if (attack.shape === 'arrow' && multishot) secondShot(x, y, target, spec, attack)
          const action = wall && attack.shape === 'single' ? { ...attack, damage: attack.wallDamage } : attack
          powers.apply(faction.player, action, x, y, units[i + 2], target, wall ? { x: x + tx, y: y + ty } : goal,
            tick, !!fire && target < buildings.length)
          if (cleared) return
        }
        continue
      }
      units[i + 4] = -1
      if (attack.shape === 'arrow') movement[index] = backing ? retreat : 0
      const band: ActionRange = { min: contact + (attack.shape === 'arrow' ? attack.minRange : 0), max: contact + range }
      if (inFlight && goal) {
        const choice = flightLanding(x, y, goal, band, radius, tick, previousLanding,
          (nx, ny) => clearObjectives(nx, ny, radius, null) && grid.blocker(units, nx, ny, i, radius) < 0, mixed?.landingSearch)
        if (choice) {
          landings.set(i, choice)
          landing = choice.point
        } else landings.delete(i)
      }
      let aim = goal ? landing : destination
      if (goal && !flying && (!backing || mixed)) {
        const targetPoint = wall ? { x: x + tx, y: y + ty } : goal
        if (mixed) {
          const route = wall ? reachableApproach : mixedApproach
          const actionRange = pursuitRange(attack, contact, range, distance, backing)
          aim = route(x, y, targetPoint, radius, { range: actionRange })
          if (!aim) continue
        } else {
          const attackRange = legacyMelee ? undefined : band
          aim = wall ? approach(x, y, targetPoint, radius, attackRange) : attackApproach(x, y, goal, radius, attackRange)
          if (aim === targetPoint) aim = undefined
        }
      }
      if (aim && aim !== goal) {
        tx = aim.x - x
        ty = aim.y - y
        distance = Math.hypot(tx, ty)
      }
      if (!distance) {
        if (landing) {
          airborne.delete(i)
          landings.delete(i)
          if (mixed) {
            mixed.takeoff = undefined
            mixed.landingSearch = landingSearch()
          }
        }
        continue
      }
      const turn = backing || wall || attack.shape === 'heal' || flying || (aim && aim !== goal)
        ? 0 : perimeter.direction(tx, ty, distance)
      const routedRetreat = backing && mixed && !flying
      const speed = backing && attack.shape === 'arrow'
        ? routedRetreat ? Math.min(distance, attack.retreatSpeed * pace(x, y)) : -attack.retreatSpeed * pace(x, y)
        : Math.min(aim && aim !== goal ? distance : Infinity, body.speed * haste * (flying ? 1 : pace(x, y)))
      const dx = (turn ? ty * turn : tx) * speed / distance
      const dy = (turn ? -tx * turn : ty) * speed / distance
      if (backing) units[i + 2] = Math.atan2(goal!.y - y, goal!.x - x)
      const checkPass = check && !flying && (attack.shape === 'single'
        || (attack.shape === 'arrow' && gap > range && gap < range + 2 * radius + speed))
      const side = turn || (index % 2 ? 1 : -1)
      for (const [cos, sin] of turns) {
        let nx = Math.fround(x + dx * cos - dy * sin * side)
        let ny = Math.fround(y + dy * cos + dx * sin * side)
        if (backing && attack.shape === 'arrow') {
          const right = level.width / 2 - radius, bottom = level.height / 2 - radius
          nx = retreatAxis(x, nx, -right, right)
          ny = retreatAxis(y, ny, -bottom, bottom)
          if (!flying && siege?.moat && crossesWater(siege.moat, x, y, nx, ny, radius)) {
            if (overlapsWater(siege.moat, nx, y, radius)) nx = x
            else ny = y
          }
          const towardX = routedRetreat ? goal!.x - x : tx, towardY = routedRetreat ? goal!.y - y : ty
          if ((nx - x) * towardX + (ny - y) * towardY > 0) continue
          if (Math.abs(nx - x) + Math.abs(ny - y) < Math.min(attack.retreatSpeed, Math.abs(speed)) / 2) continue
        }
        const blocker = grid.blocker(units, nx, ny, i, radius)
        if (blocker >= 0) {
          if (checkPass && cos === 1) {
            const passed = attack.shape === 'single'
              ? tryPass(i, blocker, dx, dy, speed)
              : attack.shape === 'arrow' && joinRank(i, blocker, target, range, attack)
            if (passed) break
          }
          continue
        }
        if (checkPass && cos === 1) movement[index] = 0
        if (flying) {
          if (!flightStep(nx, ny, radius) || !clearObjectives(nx, ny, radius, null)) continue
          if ((!landing || (cos === 1 && speed === distance)) && ground(nx, ny, radius)) {
            airborne.delete(i)
            landings.delete(i)
            if (mixed && inFlight) {
              mixed.takeoff = undefined
              mixed.landingSearch = landingSearch()
            }
          } else {
            if (mixed && !inFlight) mixed.takeoff = { x, y }
            airborne.add(i)
          }
        } else {
          if (siege?.moat && crossesWater(siege.moat, x, y, nx, ny, radius)) continue
          if (!clearOfEnemies(nx, ny, radius, null)) continue
        }
        grid.move(units, i, nx, ny)
        if (!backing) units[i + 2] = Math.atan2(ny - y, nx - x)
        units[i + 3] = (Math.max(0, units[i + 3]) + (backing ? 12 - Math.abs(speed) : speed)) % 12
        break
      }
      if (mixed && landing && airborne.has(i) && blockedLanding(mixed.landingSearch, previousLanding?.point, landing,
        Math.hypot(landing.x - units[i], landing.y - units[i + 1]), tick)) landings.delete(i)
      if (units[i + 3] >= 0 && units[i + 4] === -1 && units[i] === x && units[i + 1] === y) {
        units[i + 3] = -tick
      }
    }
    // Resolve support after damage so demolition on a deployment or repair tick wins.
    deploy(tick, units)
    if (tick % repairInterval === 0) {
      repairs = repairBuildings(level, buildings, hp, repairBudget, tick)
      heals = healGuards(level, hp, guards, restoreDefender, tick)
    }
  }

  function snapshot(buffer: ArrayBuffer | undefined): GameSnapshot {
    const storage = buffer?.byteLength === units.byteLength ? new Float32Array(buffer) : new Float32Array(units.length)
    storage.set(units)
    let playerPowerIndices: Partial<Record<number, number>> | undefined
    for (const [i, cycle] of mixedPowers) {
      if (cycle.index && units[i + 4] >= 0) (playerPowerIndices ??= {})[i] = cycle.index
    }
    return {
      ...(playerPowerIndices && { playerPowerIndices }),
      ...(powerImpacts?.length && { powerImpacts: powerImpacts.slice() }),
      castAt: { ...castAt }, spawnReadyAt: { ...spawnReadyAt },
      sessionId, hp: hp.slice(), wallHp: wallHp.slice(), data: storage.subarray(0, count * stride), count, hits, tick, impacts: { ...impacts },
      burning: burning.slice(), repairBudget: repairBudget.slice(), repairs, heals, training: training(tick), bolts: archery.bolts.slice(), shells: battery.shells.slice(), arrows: powers.snapshot(),
      unitSpecs, airborne: [...airborne], unitHeals: unitHeals.slice(),
      damage: damageEvents.slice(), effects: effects.slice(), erasures: erasures.slice(), guards: guards.map((g, index) => {
        const powerIndex = guardState.mixedPowers.get(index)?.index
        return powerIndex && g.attackTick >= 0 ? { ...g, powerIndex } : { ...g }
      }),
      deaths: deaths.slice(0, deathLength), deathUnits: deathUnits.slice(0, deathLength / deathStride),
      deathPoses: deathPoses.slice(0, deathLength / deathStride * deathPoseStride), casualties, rosterRevision,
    }
  }

  function select(kind: UnitSlot): void {
    if (playerSpecs[kind] && (!roster || roster.includes(kind))) selected = kind
  }

  return { spawn, erase, select, cast, advance, snapshot, get cleared() { return cleared } }
}
