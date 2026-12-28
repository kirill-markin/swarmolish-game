import { createArchery } from './archery.ts'
import { createBattery } from './bombard.ts'
import { siteTactics } from '../content/buildings.ts'
import { abilities as skills, baseRanks, blockPercent, cooldown, duration, trainUnit, type Spell } from '../progression.ts'
import { bodyClass, fireArrowBurn, resolveDamage, resolveGarrisonDamage, type DamageModifiers, type DamageTarget } from '../content/matchups.ts'
import { baseDamage, defenderUnit, faction, infantry, troop, type BattleUnit, type Faction } from '../content/creatures.ts'
import { unit, unitFor, unitOrder, wallAttack, type Attack, type Power, type UnitId } from '../content/units.ts'
import { actionFrame, createPowers, noTarget, reachesAir, retreating, strikesInFlight, type Shot } from './powers.ts'
import {
  crossingTicks, damageTicks, deathPoseStride, deathStride, deathTicks, deflectionTicks, effectTicks, eraserRadius, fortMaterial, isVictory, maxDeaths, passingPosition, radius, siteMaterial, siteSpec, stepMs, stride, troopSpacing, unitElevation, vanishTicks,
  type Arrow, type CombatEffect, type Damage, type Deflection, type Erasure, type GameSnapshot, type GuardSnapshot, type InspectedTroop, type Heal, type Level, type Point, type Repair,
} from '../world.ts'
import { crossesWater, overlapsWater, protectedGround, span, thickness } from '../fort.ts'
import { distanceToSegmentSquared, obstruction } from '../terrain.ts'
import { navigation, retreatAxis, type ActionRange, type Landing } from './navigation.ts'
import { createSiege } from './siege.ts'
import type { SpawnPoint } from './stroke.ts'
import { createGrid } from './grid.ts'
import { advanceGuards, coincidentRetreatTurns, createGuards, turns, type GuardActions } from './guards.ts'
import { combatRole, createConditions, front, inLane, quickWindup, role, screens, slowedSpeed, targetBonus } from './tactics.ts'
import { createPerimeter } from './perimeter.ts'
import { healGuards, repairAllowance, repairBuildings, repairInterval, supportingTower } from './support.ts'
import { createSiteTactics } from './site-tactics.ts'

// Infantry count consecutive blocked checks. Archers remember when to keep backing up.
const retreat = -1
const blockedChecks = 3
const allyNotice = 150
const spellTicks = Math.round(duration * 1000 / stepMs) + 1
const normalHit: DamageModifiers = {}
const reinforcedHit: DamageModifiers = { barracks: true }
const rankOffsets = [0, troopSpacing / 2, -troopSpacing / 2]

export function createHorde(level: Level, sessionId: number) {
  const ranks = level.upgrades ?? baseRanks
  const block = blockPercent(ranks.shields)
  const playerRace = level.playerRace ?? 'humans'
  const infantryLine = new Set(unitOrder.filter(id => unitFor(playerRace, id).line === 'infantry'))
  const playerSpecs = {} as Record<UnitId, BattleUnit>
  for (const id of unitOrder) {
    const spec = level.playerRace || id === troop.infantry || id === troop.archer
      ? trainUnit(playerRace, id, ranks) : unitFor(playerRace, id)
    playerSpecs[id] = { ...spec, id, race: playerRace, faction: faction.player }
  }
  const settlementSpecs = level.guards.map(({ creature }) => defenderUnit(creature, level.race ?? 'humans'))
  const guardPavises = settlementSpecs.flatMap((spec, i) => combatRole(spec) === role.pavise ? [i] : [])
  let playerPavises = 0
  const unitSpecs = { player: playerSpecs, settlement: settlementSpecs }
  let shieldCharge = 0
  const { fort, roster, abilities } = level
  const shieldWall = abilities?.has('shieldWall')
  const lastBlast = abilities?.has('lastBlast')
  const fire = !!abilities?.has('fireArrows')
  const multishot = abilities?.has('multishot')
  const playerHit: DamageModifiers = { siegecraft: abilities?.has('siegecraft'), deadeye: abilities?.has('deadeye') }
  const furiousHit: DamageModifiers = { ...playerHit, fury: true }
  const castAt: Partial<Record<Spell, number>> = {}
  const buildings = [...level.buildings, ...level.towers]
  const nav = navigation(level, ground, visible)
  const { approach, pace, flightLanding, clearLandings, clear: clearTerrain } = nav
  const siege = fort && createSiege(fort, buildings[fort.keep], level, nav, () => {
    clearLandings()
    guardRoutes.invalidate()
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
  const tactics = createSiteTactics(level, buildings, hp)
  const repairBudget = buildings.map(repairAllowance)
  const burning = buildings.map(() => 0)
  const nextBurn = buildings.map(() => 0)
  const ignitions: Point[] = []
  const wallTarget = fort && { wall: fortMaterial(fort, 'rampart') }
  const targetClasses: readonly DamageTarget[] = [
    ...buildings.map((_, i) => siteMaterial(level, i)),
    ...settlementSpecs.map(({ body }) => bodyClass(body)),
  ]
  const breachers = new Set(unitOrder.filter(id => {
    const attack = wallAttack(playerSpecs[id])
    return wallTarget && attack && resolveDamage(attack, wallTarget, playerHit) > 0
  }))
  let repairs: Repair[] = []
  let heals: Heal[] = []
  let maxRadius: number = radius
  const otherBodies = new Map<number, number>()
  const airborne = new Set<number>()
  const grid = createGrid({
    radiusAt: i => specAt(i).body.radius,
    maxRadius: () => maxRadius,
    standardOnly: () => otherBodies.size === 0,
    airborne: i => airborne.has(i),
  })
  const guardState = createGuards(level, hp, grid, clearOfEnemies)
  const { guards, deploy, fallen, training } = guardState
  const healingBudget = settlementSpecs.map(spec => spec.body.maxHp)
  const objectives = [...buildings, ...guards]
  const sizes = [
    ...buildings.map((_, i) => siteSpec(level, i).radius),
    ...level.guards.map(g => g.creature.body.radius),
  ]
  const guardRoutes = nav.routesAround({
    blocked: (x, y, size) => !!siege?.blocked(x, y, size) || !clearSites(x, y, { x, y }, size),
    clear: (x, y, goal, size) => (!siege || siege.clearPath(x, y, goal, size)) && clearSites(x, y, goal, size),
    visible,
  })
  const battery = createBattery(level, grid)
  const archery = createArchery(level, hp, wallHp, grid, garrisonLead,
    i => unitElevation(specAt(i).movement, airborne.has(i)), tactics.reprisal)
  const perimeters = sizes.map(size => createPerimeter(size + radius + infantry.attacks[0].trigger))
  const erasures: Erasure[] = []
  const effects: CombatEffect[] = []
  const conditions = createConditions()
  let cueTick = -1, cues = 0
  const damageEvents: Damage[] = []
  const deflections: Deflection[] = []
  const deaths = new Float64Array(maxDeaths * deathStride)
  const deathUnits = new Int32Array(maxDeaths)
  const deathPoses = new Float32Array(maxDeaths * deathPoseStride)
  let deathLength = 0
  let units = new Float32Array(256 * stride)
  let targets = new Int32Array(units.length / stride)
  let movement = new Int8Array(targets.length)
  let health = new Float32Array(targets.length)
  let shields = new Uint8Array(targets.length)
  // Only troops targeted by a creature need a handle across dense slot swaps.
  let handles = new Int32Array(targets.length)
  let troopIds = new Int32Array(targets.length)
  const tracked = new Map<number, number>()
  let nextHandle = noTarget
  const landings = new Map<number, Landing>()
  const unitHeals: NonNullable<GameSnapshot['unitHeals']>[number][] = []
  const powers = createPowers(point, sizeOf, elevationOf, hit, impactArrow, heal, sweep)
  const spawnReadyAt: Partial<Record<UnitId, number>> = {}
  let selected: UnitId | undefined = roster ? roster[0] : level.playerRace ? unit.worker : troop.infantry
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

  function spellEnd(spell: Spell): number {
    return (castAt[spell] ?? -spellTicks) + spellTicks
  }

  function active(spell: Spell): boolean {
    return tick < spellEnd(spell)
  }

  function garrisonMovement(handle: number, ticks: number, hasteTicks: number): number {
    const moving = handle ? conditions.movementTicks(handle, tick, ticks) : ticks
    const hasted = handle && hasteTicks ? conditions.movementTicks(handle, tick, hasteTicks) : hasteTicks
    return moving + .5 * hasted
  }

  function garrisonLead(i: number, flightTicks: number): number {
    const spec = specAt(i)
    const speed = !level.playerRace && (spec.id === troop.infantry || spec.id === troop.archer)
      ? infantry.body.speed : spec.body.speed
    const handle = handles[i / stride]
    const x = units[i], y = units[i + 1]
    const hasteTicks = Math.max(0, Math.min(flightTicks, spellEnd('haste') - tick))
    let moving = garrisonMovement(handle, flightTicks, hasteTicks)
    // Count movement from the launch tick up to the tick before impact.
    const cinderTicks = airborne.has(i) ? 0 : Math.min(flightTicks, tactics.cinderTicks(tick, x, y))
    if (cinderTicks) moving -= (1 - siteTactics.cinderPace) * garrisonMovement(handle, cinderTicks, Math.min(hasteTicks, cinderTicks))
    const terrainPace = spec.movement.kind === 'flight' ? 1 : pace(x, y)
    return speed * terrainPace * moving
  }

  function enemyHp(k: number): number {
    if (k >= objectives.length) return wallHp[k - objectives.length]
    return k < buildings.length ? hp[k] : guards[k - buildings.length].hp
  }

  function visible(from: Point, x: number, y: number): boolean {
    return !siege || !hp[fort!.keep] || siege.visible(from, x, y)
  }

  function specAt(i: number): BattleUnit {
    return playerSpecs[units[i + 5] as UnitId]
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

  function targetAirborne(target: number): boolean {
    return target < 0 ? airborne.has(tracked.get(target)!)
      : target >= buildings.length && !!guards[target - buildings.length]?.airborne
  }

  function elevationOf(target: number): number {
    if (!targetAirborne(target)) return 0
    const spec = target < 0 ? specAt(tracked.get(target)!) : settlementSpecs[target - buildings.length]
    return unitElevation(spec.movement, true)
  }

  function wounded(target: number): boolean {
    if (target >= buildings.length) {
      const index = target - buildings.length
      return healingBudget[index] > 0 && guards[index].hp < settlementSpecs[index].body.maxHp
    }
    const i = tracked.get(target)!
    return health[i / stride] < specAt(i).body.maxHp
  }

  function reach(spec: BattleUnit, target: number): number {
    const trigger = spec.powers[0].trigger
    return target >= 0 && target < buildings.length ? spec.structureRange ?? trigger : trigger
  }

  function nearestObjective(x: number, y: number, spec: BattleUnit): number {
    let building = noTarget, guard = noTarget
    let buildingDistance = Infinity, guardDistance = Infinity, guardGap = Infinity, guardScore = Infinity
    const airStrike = strikesInFlight(spec.movement)
    const canAimUp = reachesAir(spec.powers[0], spec.movement)
    const kind = level.playerRace ? combatRole(spec) : -1
    for (let k = 0; k < objectives.length; k++) {
      if (!enemyHp(k)) continue
      const dx = objectives[k].x - x
      const dy = objectives[k].y - y
      const squared = dx * dx + dy * dy
      if (k < buildings.length) {
        if (squared < buildingDistance && (airStrike || k === fort?.keep || visible(buildings[k], x, y))) {
          buildingDistance = squared
          building = k
        }
      } else {
        const above = targetAirborne(k)
        if (above && !canAimUp) continue
        const gap = Math.sqrt(squared) - sizes[k]
        const index = k - buildings.length
        const foe = guards[index]
        const bonus = targetBonus(kind, gap, foe.attackTick >= 0, foe.hp, settlementSpecs[index].body.maxHp)
        if (gap - bonus < guardScore && (above || airStrike || visible(foe, x, y))) {
          guardDistance = squared
          guardScore = gap - bonus
          guardGap = gap
          guard = k
        }
      }
    }
    if (building < 0 || guard < 0) return Math.max(building, guard)
    if (guardScore < guardGap || guardGap <= spec.body.radius + reach(spec, guard)) return guard
    if (guardDistance > 96 ** 2) return building
    return buildingDistance <= (sizes[building] + spec.body.radius + reach(spec, building)) ** 2 ? building : guard
  }

  function nearestAlly(i: number, x: number, y: number): number {
    let best = Infinity, target = -1
    for (const j of grid.within(units, x, y, allyNotice)) {
      if (i === j) continue
      const ally = specAt(j)
      if (ally.powers[0].shape === 'heal' && health[j / stride] >= ally.body.maxHp) continue
      const distance = (x - units[j]) ** 2 + (y - units[j + 1]) ** 2
      const score = distance + (health[j / stride] < ally.body.maxHp ? 0 : allyNotice ** 2)
      if (score >= best) continue
      target = j
      best = score
    }
    return target < 0 ? noTarget : track(target)
  }

  function guardAlly(self: number, x: number, y: number): number {
    let best = Infinity, target = noTarget
    for (let k = 0; k < guards.length; k++) {
      if (self === k || !guards[k].hp || !healingBudget[k]) continue
      const hurt = wounded(buildings.length + k)
      if (!hurt && settlementSpecs[k].powers[0].shape === 'heal') continue
      const distance = (x - guards[k].x) ** 2 + (y - guards[k].y) ** 2
      const score = distance + (hurt ? 0 : allyNotice ** 2)
      if (distance > allyNotice ** 2 || score >= best) continue
      target = buildings.length + k
      best = score
    }
    return target
  }

  function chooseTarget(x: number, y: number, spec: BattleUnit): number {
    const target = nearestObjective(x, y, spec)
    if (target !== fort?.keep || !breachers.has(spec.id)) return target
    const section = siege!.sectionAhead(x, y, spec.body.radius)
    return section < 0 ? target : objectives.length + section
  }

  function ground(x: number, y: number, size: number): boolean {
    return !obstruction(level, x, y, size) && !siege?.blocked(x, y, size)
  }

  function clearObjectives(x: number, y: number, size: number, self: GuardSnapshot | null, layer?: 'air'): boolean {
    for (let k = 0; k < objectives.length; k++) {
      const enemy = objectives[k]
      if (self === enemy || !enemyHp(k)) continue
      if (k >= buildings.length && targetAirborne(k) !== (layer === 'air')) continue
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

  function canLand(x: number, y: number, size: number, self: number): boolean {
    return ground(x, y, size) && clearObjectives(x, y, size, null) && grid.blocker(units, x, y, self, size) < 0
  }

  function spawn(sample: SpawnPoint): void {
    if (cleared || selected === undefined) return
    const cooldown = unitFor(playerRace, selected).spawnCooldownTicks
    if (cooldown && tick < (spawnReadyAt[selected] ?? 0)) return
    const x = Math.fround(sample.x)
    const y = Math.fround(sample.y)
    const spec = playerSpecs[selected]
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
      const nextIds = new Int32Array(next.length)
      nextIds.set(troopIds)
      troopIds = nextIds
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
    if (combatRole(spec) === role.pavise) playerPavises++
    if (sample.reserve) effects.push({ kind: 'reserves', x, y, tick })
    units[i + 5] = selected
    movement[count] = 0
    health[count] = spec.body.maxHp
    troopIds[count] = count + rosterRevision + 1
    shields[count] = shieldWall && infantryLine.has(selected) ? 1 : 0
    const k = spec.powers[0].shape === 'heal' ? nearestAlly(i, x, y) : chooseTarget(x, y, spec)
    targets[count] = k
    const target = point(k)
    units[i + 2] = target ? Math.atan2(target.y - y, target.x - x) : 0
    units[i + 3] = level.playerRace && combatRole(spec) === role.archer ? -tick - 1 : (count * 5) % 12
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

  function hurtByGarrison(target: number, x: number, y: number): void {
    const i = screenTroop(target, x, y, noTarget, undefined)
    if (i !== target) cue('cover', units[i], units[i + 1])
    const spec = specAt(i)
    hurt(i, braced(spec, resolveGarrisonDamage(bodyClass(spec.body)), units[i], units[i + 1], x, y,
      units[i + 2], units[i + 3], units[i + 4]))
  }

  function hurt(i: number, damage: number, contact?: Point): void {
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
    const elevation = unitElevation(spec.movement, airborne.has(i))
    if (amount > 0) damageEvents.push({
      kind: 'incoming', x: contact?.x ?? units[i], y: contact?.y ?? units[i + 1], tick, amount,
      ...(elevation ? { elevation } : {}), ...(contact ? { flash: faction.enemy } : {}),
    })
    if (saved) {
      shields[index] = 0
      effects.push({ kind: 'shieldWall', x: units[i], y: units[i + 1], tick })
      return
    }
    if (health[index] > 0) return
    casualties++
    const blast = !!lastBlast && infantry
    recordDeath(removalPose(i), faction.player, spec.id, elevation, blast)
    if (blast) {
      impacts.blast++
      const x = units[i], y = units[i + 1]
      for (let k = 0; k < objectives.length; k++) {
        const enemy = objectives[k]
        const dx = enemy.x - x, dy = enemy.y - y
        const squared = dx * dx + dy * dy
        if (enemyHp(k) && !targetAirborne(k) && squared <= (sizes[k] + skills.lastBlast.radius) ** 2 && visible(enemy, x, y)) {
          const edge = squared ? sizes[k] / Math.sqrt(squared) : 0
          strike(k, skills.lastBlast.damage, 'blast', enemy.x - dx * edge, enemy.y - dy * edge, x, y)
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
    const spec = specAt(i)
    if (combatRole(spec) === role.pavise) playerPavises--
    const size = spec.body.radius
    if (size !== radius) {
      const remaining = otherBodies.get(size)! - 1
      if (remaining) otherBodies.set(size, remaining)
      else {
        otherBodies.delete(size)
        if (size === maxRadius) maxRadius = Math.max(radius, ...otherBodies.keys())
      }
    }
    if (handles[index]) {
      conditions.clear(handles[index])
      tracked.delete(handles[index])
    }
    airborne.delete(i)
    landings.delete(i)
    if (last !== i) {
      units.copyWithin(i, last, last + stride)
      targets[index] = targets[count]
      movement[index] = movement[count]
      health[index] = health[count]
      troopIds[index] = troopIds[count]
      shields[index] = shields[count]
      handles[index] = handles[count]
      if (handles[index]) tracked.set(handles[index], i)
      if (airborne.delete(last)) airborne.add(i)
      const landing = landings.get(last)
      if (landing) {
        landings.set(i, landing)
        landings.delete(last)
      }
    }
    handles[count] = 0
    troopIds[count] = 0
    units.fill(0, last, last + stride)
  }

  function strike(k: number, damage: number, kind: Exclude<Damage['kind'], 'incoming' | 'sappers'>,
    x: number, y: number, sourceX: number, sourceY: number, flash?: Faction,
  ): void {
    const life = enemyHp(k)
    const loss = Math.min(life, damage)
    if (!loss) return
    if (loss === life && k >= buildings.length && k < objectives.length && tactics.ward(k - buildings.length)) {
      deflect(x, y, undefined, elevationOf(k))
      return
    }
    hits++
    const elevation = elevationOf(k)
    damageEvents.push({ kind, x, y, tick, amount: loss, ...(elevation ? { elevation } : {}), ...(flash === undefined ? {} : { flash }) })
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
        else guardRoutes.invalidate()
      } else tactics.damaged(k, tick, x, y, { x: sourceX, y: sourceY })
    } else {
      const index = k - buildings.length
      const g = guards[index]
      g.hp -= loss
      if (!g.hp) {
        const spec = settlementSpecs[index]
        recordDeath(g, faction.enemy, index, unitElevation(spec.movement, g.airborne), false)
        conditions.clear(k)
        fallen(index, tick)
        healingBudget[index] = spec.body.maxHp
      }
    }
    if (!enemyHp(k)) cleared = isVictory({ hp, guards })
  }

  function tryPass(i: number, j: number, dx: number, dy: number, speed: number): boolean {
    const index = i / stride
    const checks = movement[index] + 1
    movement[index] = 0
    const size = specAt(i).body.radius
    const other = specAt(j)
    if (other.body.radius !== size || other.powers[0].shape !== 'arrow' || airborne.has(j) || units[j + 4] < -1) return false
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

  function deflect(x: number, y: number, shot: Arrow | undefined, elevation: number): void {
    // At most two effects per tick, including when a whole sweep is blocked.
    if (deflections.at(-2)?.tick === tick) return
    deflections.push({ x, y, tick, ...(elevation ? { elevation } : {}),
      ...(shot ? { ricochet: Math.atan2(shot.y - y, shot.x - x) } : {}) })
  }

  function cue(kind: 'rush' | 'cover' | 'disrupt' | 'expose', x: number, y: number): void {
    if (cueTick !== tick) {
      cueTick = tick
      cues = 0
    }
    if (cues++ < 3) effects.push({ kind, x, y, tick })
  }

  function suppressed(target: number): number {
    return conditions.stopped(target, tick) ? 0 : conditions.slowed(target, tick) ? slowedSpeed : 1
  }

  function targetPressure(size: number, incoming: boolean, x: number, y: number, dx: number, dy: number): boolean {
    // Sample one body-width beyond the far edge of the target.
    const scale = (size + 5) / Math.hypot(dx, dy)
    const px = x - dx * scale, py = y - dy * scale
    if (!incoming) {
      const goal = { x, y }
      return grid.within(units, px, py, 5, 'body').some(ally => !airborne.has(ally) && visible(goal, units[ally], units[ally + 1]))
    }
    return guards.some(ally => ally.hp > 0 && !ally.airborne
      && (ally.x - px) ** 2 + (ally.y - py) ** 2 <= 9 ** 2 && visible(ally, x, y))
  }

  function braced(spec: BattleUnit, damage: number, x: number, y: number, sourceX: number, sourceY: number,
    facing: number, phase: number, swing: number): number {
    if (damage && combatRole(spec) === role.warden && (phase < 0 || swing >= 0) && front(sourceX - x, sourceY - y, facing) > 0) {
      cue('cover', x, y)
      return Math.ceil(damage / 2)
    }
    return damage
  }

  function screenTroop(i: number, x: number, y: number, excluded: number, sightline: Point | undefined): number {
    if (!playerPavises || airborne.has(i) || combatRole(specAt(i)) === role.pavise) return i
    const px = units[i], py = units[i + 1]
    for (const j of grid.within(units, px, py, 23)) {
      if (airborne.has(j) || handles[j / stride] === excluded || combatRole(specAt(j)) !== role.pavise
        || !screens(x, y, px, py, units[j], units[j + 1])
        || (sightline && !visible(sightline, units[j], units[j + 1]))) continue
      return j
    }
    return i
  }

  function screenGuard(target: number, x: number, y: number, excluded: number, sightline: Point | undefined): number {
    const index = target - buildings.length
    if (!guardPavises.length || guards[index].airborne || combatRole(settlementSpecs[index]) === role.pavise) return target
    const goal = guards[index]
    for (const j of guardPavises) {
      const cover = guards[j]
      if (buildings.length + j === excluded || !cover.hp || cover.airborne || (cover.x - goal.x) ** 2 + (cover.y - goal.y) ** 2 > 23 ** 2
        || !screens(x, y, goal.x, goal.y, cover.x, cover.y)
        || (sightline && !visible(sightline, cover.x, cover.y))) continue
      return buildings.length + j
    }
    return target
  }

  function screenedTarget(target: number, x: number, y: number, excluded: number, sightline: Point | undefined): number {
    if (target < 0) return track(screenTroop(tracked.get(target)!, x, y, excluded, sightline))
    return target >= buildings.length && target < objectives.length ? screenGuard(target, x, y, excluded, sightline) : target
  }

  function impactArrow(shot: Shot, contact: Point | undefined): void {
    const { target, attack, boosted, role: kind, x, y, toX, toY } = shot
    let primary = noTarget, pierce = false, inAir = false
    let anchor = contact ?? { x: toX, y: toY }
    if (contact) {
      primary = target
      const screen = screenedTarget(target, x, y, noTarget, undefined)
      if (screen !== target) {
        const cover = point(screen)!
        if (visible(shot, cover.x, cover.y)) {
          primary = screen
          contact = anchor = cover
          cue('cover', cover.x, cover.y)
        }
      }
      inAir = targetAirborne(primary)
      if (kind === role.arbalist) {
        anchor = point(primary)!
        pierce = visible(shot, anchor.x, anchor.y)
      }
      hit(primary, attack, contact.x, contact.y, boosted, kind, x, y, shot)
    }
    if (pierce || kind === role.spitter || (primary !== noTarget && kind === role.spinecaster)) {
      arrowTactic(shot, primary, anchor, inAir)
    }
  }

  function arrowTactic(shot: Shot, primary: number, anchor: Point, primaryInAir: boolean): void {
    const { x, y } = anchor
    const dx = x - shot.x, dy = y - shot.y
    const burst = shot.role === role.spitter
    const spread = shot.role === role.spinecaster
    const source = spread ? shot : anchor
    if (spread && dx * dx + dy * dy > 53 ** 2) return
    const incoming = shot.target < 0
    const inAir = !burst && primaryInAir
    const range = burst ? 16 : 23
    let best = range ** 2, next = noTarget
    function consider(candidate: number, px: number, py: number, above: boolean): void {
      const ox = px - x, oy = py - y
      const distance = ox * ox + oy * oy
      if (above !== inAir || distance > best || !visible(source, px, py)) return
      if (burst) {
        const spec = incoming ? specAt(candidate) : settlementSpecs[candidate - buildings.length]
        if (spec.movement.kind !== 'flight') conditions.slow(incoming ? track(candidate) : candidate, tick)
      } else if (spread || inLane(dx, dy, ox, oy, 6)) {
        best = distance
        next = candidate
      }
    }
    if (incoming) {
      const recipient = tracked.get(primary)
      for (const i of grid.within(units, x, y, range)) {
        if (burst || i !== recipient) consider(i, units[i], units[i + 1], airborne.has(i))
      }
    } else {
      for (let i = 0; i < guards.length; i++) {
        const k = buildings.length + i
        if (guards[i].hp && (burst || k !== primary)) consider(k, guards[i].x, guards[i].y, !!guards[i].airborne)
      }
    }
    if (burst) cue('disrupt', x, y)
    if (next !== noTarget) {
      const target = incoming ? track(next) : next
      const victim = screenedTarget(target, source.x, source.y, primary, spread ? shot : undefined)
      const p = point(victim)!
      if (victim !== target) {
        if (!spread && !visible(source, p.x, p.y)) return
        cue('cover', p.x, p.y)
      }
      cue('rush', p.x, p.y)
      hit(victim, { ...shot.attack, damage: Math.ceil(shot.attack.damage / 2) }, p.x, p.y, shot.boosted, undefined, shot.x, shot.y)
    }
  }

  function bodyHit(
    target: number, kind: number | undefined, damage: number, arrow: boolean,
    x: number, y: number, sourceX: number, sourceY: number, facing: number, phase: number, swing: number, spec: BattleUnit, inFlight: boolean | undefined,
  ): number {
    const incoming = target < 0
    const dx = sourceX - x, dy = sourceY - y
    if (arrow) damage = braced(spec, damage, x, y, sourceX, sourceY, facing, phase, swing)
    if (damage && (kind === role.cinderblade && front(dx, dy, facing) < -.45 * Math.hypot(dx, dy)
      || kind === role.peasant && targetPressure(spec.body.radius, incoming, x, y, dx, dy))) {
      cue('rush', x, y)
      damage *= 2
    }
    if (damage && conditions.marked(target, tick)) damage += Math.ceil(damage / 2)
    if (!inFlight && (kind === role.mauler || kind === role.bell) && swing >= 0 && swing < actionFrame(spec.powers[0])) {
      conditions.stop(target, tick)
      if (incoming) {
        const i = tracked.get(target)!
        units[i + 3] = -tick
        units[i + 4] = -1
      } else {
        const guard = guards[target - buildings.length]
        guard.runPhase = guard.attackTick = -1
      }
      cue('disrupt', x, y)
    }
    if (damage && kind === role.ashbow && phase >= 0 && swing === -1 && spec.movement.kind !== 'flight') {
      conditions.slow(target, tick)
      cue('disrupt', x, y)
    }
    if (damage && kind === role.breaker) {
      conditions.mark(target, tick)
      cue('expose', x, y)
    }
    return damage
  }

  function hit(target: number, attack: Attack, x: number, y: number, boosted: boolean,
    kind: number | undefined, sourceX: number, sourceY: number, shot?: Arrow,
  ): void {
    const arrow = attack.shape === 'arrow'
    if (target < 0) {
      impacts[arrow ? 'arrowArmor' : 'bladeArmor']++
      const i = tracked.get(target)!
      const spec = specAt(i)
      const base = resolveDamage(attack, bodyClass(spec.body), boosted ? reinforcedHit : normalHit)
      const damage = bodyHit(target, kind, base, arrow, units[i], units[i + 1], sourceX, sourceY,
        units[i + 2], units[i + 3], units[i + 4], spec, airborne.has(i))
      if (damage) hurt(i, damage, attack.shape === 'single' ? { x, y } : undefined)
      else deflect(x, y, shot, elevationOf(target))
      return
    }
    const surface = target >= objectives.length ? wallTarget! : targetClasses[target]
    const structure = target < buildings.length || target >= objectives.length
    if (arrow) impacts[structure ? 'arrowStone' : 'arrowArmor']++
    else impacts[structure ? 'bladeStone' : 'bladeArmor']++
    let damage = resolveDamage(attack, surface, active('fury') ? furiousHit : playerHit)
    if (!structure) {
      const index = target - buildings.length
      const g = guards[index]
      damage = bodyHit(target, kind, damage, arrow, g.x, g.y, sourceX, sourceY, g.facing, g.runPhase, g.attackTick,
        settlementSpecs[index], g.airborne)
    } else if (damage && kind === role.peasant && target < buildings.length) {
      const building = buildings[target]
      if (targetPressure(sizes[target], false, building.x, building.y, sourceX - building.x, sourceY - building.y)) {
        cue('rush', x, y)
        damage *= 2
      }
    }
    const burn = shot?.flaming ? fireArrowBurn(attack, surface, fire) : undefined
    if (arrow && (damage || burn) && tactics.gust(target, tick)) {
      deflect(x, y, shot, elevationOf(target))
      return
    }
    if (damage) strike(target, damage, arrow ? 'arrow' : 'melee', x, y, sourceX, sourceY, attack.shape === 'single' ? faction.player : undefined)
    else if (!burn) deflect(x, y, shot, elevationOf(target))
    if (kind === role.bell && structure && enemyHp(target) && archery.suppress(target, tick + 48)) cue('disrupt', x, y)
    if (burn && hp[target]) {
      if (!burning[target]) {
        nextBurn[target] = tick + burn.interval
        ignitions[target] = { x: sourceX, y: sourceY }
      }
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

  function sweep(
    owner: Faction, x: number, y: number, center: Point, attack: Extract<Attack, { shape: 'forwardCircle' }>, boosted: boolean, edge: 'body' | undefined, kind: number | undefined,
  ): void {
    const range = attack.areaRadius
    impacts.slam++
    if (kind === role.maw) cue('disrupt', center.x, center.y)
    if (owner === faction.enemy) {
      const source = { x, y }
      const reach = edge === 'body' ? range : range - radius
      const victims = grid.within(units, center.x, center.y, reach, 'body').sort((a, b) => b - a)
      for (const i of victims) {
        const px = units[i], py = units[i + 1]
        if (airborne.has(i) || !visible(source, px, py)) continue
        const victim = specAt(i)
        const strike = counterStrike(attack, units[i + 4] >= 0 && victim.powers[0].shape !== 'heal')
        let damage = resolveDamage(strike, bodyClass(victim.body), boosted ? reinforcedHit : normalHit)
        if (kind === role.maw && victim.movement.kind !== 'flight') conditions.slow(track(i), tick)
        if (damage && conditions.marked(handles[i / stride], tick)) damage += Math.ceil(damage / 2)
        if (damage) hurt(i, damage)
        else deflect(px, py, undefined, 0)
      }
      return
    }
    for (let k = 0; k < objectives.length; k++) {
      const goal = objectives[k]
      if (enemyHp(k) && !targetAirborne(k)
        && (center.x - goal.x) ** 2 + (center.y - goal.y) ** 2 <= (range + sizes[k]) ** 2 && visible(goal, x, y)) {
        const i = k - buildings.length
        const engaged = i >= 0 && guards[i].attackTick >= 0 && settlementSpecs[i].powers[0].shape !== 'heal'
        if (kind === role.maw && i >= 0 && settlementSpecs[i].movement.kind !== 'flight') conditions.slow(k, tick)
        hit(k, counterStrike(attack, engaged), goal.x, goal.y, false, kind, x, y)
      }
    }
  }

  function counterStrike(attack: Extract<Attack, { shape: 'forwardCircle' }>, engaged: boolean): Attack {
    return attack.counter && engaged ? { ...attack, damage: attack.damage * attack.counter } : attack
  }

  function secondShot(x: number, y: number, first: number, spec: BattleUnit, bow: Extract<Power, { shape: 'arrow' }>): void {
    let target = noTarget
    let flaming = false
    const modifiers = active('fury') ? furiousHit : playerHit
    for (let k = 0; k < objectives.length; k++) {
      if (k === first || !enemyHp(k)) continue
      const goal = objectives[k]
      const gap = Math.hypot(goal.x - x, goal.y - y) - sizes[k] - spec.body.radius
      if (gap < bow.minRange || gap > reach(spec, k) || (!targetAirborne(k) && !visible(goal, x, y))) continue
      const surface = targetClasses[k]
      const burn = fireArrowBurn(bow, surface, fire)
      if (burn || resolveDamage(bow, surface, modifiers) > 0) {
        target = k
        flaming = !!burn
        break
      }
      if (target === noTarget) target = k
    }
    if (target !== noTarget) powers.apply(faction.player, bow, x, y, 0, target, objectives[target], tick, flaming, false)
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
        if (airborne.has(k)) continue
        if (specAt(k).powers[0].shape !== 'arrow' || movement[k / stride] === retreat) return false
      }
    }
    return true
  }

  function joinRank(i: number, j: number, target: number, range: number, bow: Extract<Power, { shape: 'arrow' }>): boolean {
    const radius = specAt(i).body.radius
    const other = specAt(j)
    if (other.body.radius !== radius || other.powers[0].shape !== 'arrow' || units[j + 4] < 0 || targets[j / stride] !== target) return false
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
    clear: (x, y, size, self, layer) => layer === 'air'
      ? flightStep(x, y, size) && clearObjectives(x, y, size, self, 'air')
      : clearTerrain(self.x, self.y, { x, y }, size) && (!siege || siege.clearPath(self.x, self.y, { x, y }, size))
        && clearObjectives(x, y, size, self),
    land: (x, y, size, self) => ground(x, y, size) && clearObjectives(x, y, size, self),
    priority: (kind, gap, i) => targetBonus(kind, gap, units[i + 4] >= 0, health[i / stride], specAt(i).body.maxHp),
    paceFor: index => suppressed(buildings.length + index),
    cue: (x, y) => cue('rush', x, y),
    visible, track, troopRadius: i => specAt(i).body.radius, ally: guardAlly, point, size: sizeOf,
    airborne: targetAirborne, wounded, pace, flightLanding,
    charge: tactics.charge, recoveringFaster: tactics.recoveringFaster,
    approach: (x, y, goal, size, range) => {
      const waypoint = attackApproach(x, y, goal, size, range)
      if (!level.terrain || clearSites(x, y, waypoint, size)) return waypoint
      return guardRoutes.reachableApproach(x, y, goal, size, range)
    },
    apply: (index, target, goal) => {
      const { x, y, facing } = guards[index]
      const legacy = !('id' in level.guards[index].creature)
      const [power] = settlementSpecs[index].powers
      const boosted = power.shape !== 'heal' && supportingTower(level, hp, 'barracks', guards[index]) >= 0
      powers.apply(faction.enemy, power, x, y, facing, target, goal, tick, false, boosted, legacy ? undefined : 'body', combatRole(settlementSpecs[index]))
    },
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
    let fadedHits = 0
    while (fadedHits < damageEvents.length && tick - damageEvents[fadedHits].tick >= damageTicks) fadedHits++
    if (fadedHits) damageEvents.splice(0, fadedHits)
    let fadedDeflections = 0
    while (fadedDeflections < deflections.length && tick - deflections[fadedDeflections].tick >= deflectionTicks) fadedDeflections++
    if (fadedDeflections) deflections.splice(0, fadedDeflections)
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
    advanceGuards(level, guardState, settlementSpecs, units, grid, guardActions, tick)
    const shells = battery.advance(tick, hp, units, hurt)
    impacts.blast += shells
    archery.advance(tick, units, hurtByGarrison)
    if (fire) {
      const { interval, damage } = skills.fireArrows
      for (let k = 0; k < burning.length; k++) {
        if (!burning[k]) continue
        burning[k]--
        if (tick === nextBurn[k]) {
          nextBurn[k] += interval
          const { x, y } = buildings[k]
          strike(k, damage, 'fire', x, y, ignitions[k].x, ignitions[k].y)
        }
      }
    }
    powers.land(tick)
    if (cleared) return
    const slowed = tactics.cinders(tick, units, grid)
    for (let k = 0; k < objectives.length; k++) {
      if (enemyHp(k)) perimeters[k].update(grid, units, objectives[k].x, objectives[k].y)
    }
    for (let i = 0; i < count * stride; i += stride) {
      const x = units[i]
      const y = units[i + 1]
      const index = i / stride
      const previousSwing = units[i + 4]
      if (previousSwing < -1) {
        if (tick + units[i + 4] + 1 < crossingTicks(units[i + 3])) continue
        units[i + 4] = -1
        units[i + 3] = 0
      }
      const speedFactor = handles[index] ? suppressed(handles[index]) : 1
      if (!speedFactor) continue
      const spec = specAt(i)
      const kind = level.playerRace ? combatRole(spec) : -1
      const { body, movement: travel, powers: [attack] } = spec
      const radius = body.radius
      const flying = travel.kind === 'flight'
      const airStrike = strikesInFlight(travel)
      if (airStrike && units[i + 4] >= attack.impactTick) {
        const swing = ++units[i + 4]
        if (swing >= attack.impactTick + 4 && airborne.has(i) && canLand(x, y, radius, i)) airborne.delete(i)
        if (swing < attack.ticks) continue
        units[i + 4] = -1
      }
      const check = (index + tick) % 4 === 0
      let target = targets[index]
      if (attack.shape === 'heal' && units[i + 4] >= actionFrame(attack)) {
        if (++units[i + 4] === attack.ticks - 1) {
          units[i + 4] = -1
          targets[index] = nearestAlly(i, x, y)
        }
        continue
      }
      const watchGuards = attack.shape === 'arrow' && guards.length > 0
      const lost = target !== noTarget && (!alive(target)
        || (attack.shape !== 'heal' && targetAirborne(target) && !reachesAir(attack, travel)))
      if (lost || (check && (units[i + 4] < 0 || watchGuards || target >= objectives.length))) {
        const next = attack.shape === 'heal' ? nearestAlly(i, x, y) : chooseTarget(x, y, spec)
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
          powers.apply(faction.player, attack, x, y, units[i + 2], target, undefined, tick, false, false, undefined, kind)
          if (cleared) return
        }
        if (swing < attack.ticks - 1) continue
        units[i + 4] = -1
        continue
      }
      const wall = fort?.walls[target - objectives.length]
      const goal = target >= 0 ? (wall ?? objectives[target]) : point(target)
      if (!goal) {
        if (airborne.has(i) && canLand(x, y, radius, i)) {
          airborne.delete(i)
          landings.delete(i)
        }
        units[i + 4] = -1
        if (units[i + 3] >= 0) units[i + 3] = -tick
        continue
      }
      let tx = goal.x - x, ty = goal.y - y
      if (wall) {
        if (wall.vertical) ty -= Math.max(-span / 2, Math.min(span / 2, ty))
        else tx -= Math.max(-span / 2, Math.min(span / 2, tx))
      }
      let distance = Math.sqrt(tx * tx + ty * ty)
      const perimeter = perimeters[target]
      const contact = sizeOf(target) + radius
      const gap = distance - contact
      if (airStrike && units[i + 4] <= 0 && !airborne.has(i) && clearObjectives(x, y, radius, null, 'air')
        && grid.blocker(units, x, y, i, radius, 'air') < 0) airborne.add(i)
      const inFlight = flying && airborne.has(i)
      const backing = !inFlight && retreating(attack, gap, movement[index] === retreat)
      const range = reach(spec, target)
      const legacyMelee = !level.playerRace && spec.id === troop.infantry && attack.shape === 'single'
      if ((!inFlight || airStrike) && !backing && gap <= range
        && (wall || legacyMelee || (airStrike && inFlight) || (attack.shape === 'arrow' && targetAirborne(target)) || visible(goal, x, y))) {
        movement[index] = 0
        units[i + 2] = Math.atan2(ty, tx)
        if (attack.shape === 'heal' && units[i + 4] < 0 && !wounded(target)) {
          if (units[i + 3] >= 0) units[i + 3] = -tick
          continue
        }
        const opening = units[i + 4] < 0
        let start = spec.id === troop.infantry || spec.id === troop.archer ? index % 6 : 0
        if (opening) {
          // A retarget can clear the attack frame while the troop is still planted.
          const quick = quickWindup(kind, gap, previousSwing === -1 && units[i + 3] >= 0)
          if (quick || (target >= buildings.length && target < objectives.length
            && targetBonus(kind, gap, guards[target - buildings.length].attackTick >= 0, enemyHp(target),
              settlementSpecs[target - buildings.length].body.maxHp))) cue('rush', x, y)
          start = Math.min(actionFrame(attack) - 1, start + quick)
        }
        const swing = opening ? start : (units[i + 4] + 1) % attack.ticks
        if (units[i + 3] < 0) units[i + 3] = 0
        units[i + 4] = swing
        if (swing === actionFrame(attack)) {
          if (attack.shape === 'arrow' && multishot) secondShot(x, y, target, spec, attack)
          powers.apply(faction.player, attack, x, y, units[i + 2], target, wall ? { x: x + tx, y: y + ty } : goal,
            tick, target >= 0 && target < buildings.length && !!fireArrowBurn(attack, targetClasses[target], fire), false, undefined, kind)
          if (cleared) return
        }
        continue
      }
      units[i + 4] = -1
      if (attack.shape === 'arrow') movement[index] = backing ? retreat : 0
      const band: ActionRange = { min: contact + (attack.shape === 'arrow' ? attack.minRange : 0), max: contact + range }
      let landing: Point | undefined
      if (inFlight && !airStrike) {
        const choice = flightLanding(x, y, goal, band, radius, tick, landings.get(i),
          (nx, ny) => clearObjectives(nx, ny, radius, null) && grid.blocker(units, nx, ny, i, radius) < 0)
        if (choice) {
          landings.set(i, choice)
          landing = choice.point
        } else landings.delete(i)
      }
      let aim = landing
      if (!backing && !flying) {
        const destination = wall ? { x: x + tx, y: y + ty } : goal
        const attackRange = legacyMelee ? undefined : band
        aim = wall ? approach(x, y, destination, radius, attackRange) : attackApproach(x, y, goal, radius, attackRange)
        if (aim === destination) aim = undefined
      }
      if (aim && aim !== goal) {
        tx = aim.x - x
        ty = aim.y - y
        distance = Math.hypot(tx, ty)
      }
      const coincidentRetreat = backing && !distance
      if (coincidentRetreat) tx = distance = 1
      if (!distance) {
        if (units[i + 3] >= 0) units[i + 3] = -tick
        if (landing) {
          airborne.delete(i)
          landings.delete(i)
        }
        continue
      }
      const turn = backing || wall || attack.shape === 'heal' || flying || (aim && aim !== goal)
        ? 0 : perimeter.direction(tx, ty, distance)
      const movementFactor = !inFlight && slowed.has(i) ? speedFactor * siteTactics.cinderPace : speedFactor
      const speed = backing && attack.shape === 'arrow' ? -attack.retreatSpeed * pace(x, y) * movementFactor
        : Math.min(aim && aim !== goal ? distance : Infinity, body.speed * haste * (flying ? 1 : pace(x, y)) * movementFactor)
      const dx = (turn ? ty * turn : tx) * speed / distance
      const dy = (turn ? -tx * turn : ty) * speed / distance
      if (backing) units[i + 2] = Math.atan2(ty, tx)
      const checkPass = check && !flying && (attack.shape === 'single'
        || (attack.shape === 'arrow' && gap > range && gap < range + 2 * radius + speed))
      const side = turn || (index % 2 ? 1 : -1)
      for (const [cos, sin] of coincidentRetreat ? coincidentRetreatTurns : turns) {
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
          if (!coincidentRetreat && (nx - x) * tx + (ny - y) * ty > 0) continue
          if (Math.abs(nx - x) + Math.abs(ny - y) < -speed / 2) continue
        }
        const above = flying && (airStrike || !ground(nx, ny, radius) || (inFlight
          && ((!!landing && !(cos === 1 && speed === distance)) || !canLand(nx, ny, radius, i))))
        const blocker = grid.blocker(units, nx, ny, i, radius, above ? 'air' : undefined)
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
          if (!flightStep(nx, ny, radius) || !clearObjectives(nx, ny, radius, null, above ? 'air' : undefined)) continue
          if (!above) {
            airborne.delete(i)
            landings.delete(i)
          } else airborne.add(i)
        } else {
          if (siege?.moat && crossesWater(siege.moat, x, y, nx, ny, radius)) continue
          if (!clearOfEnemies(nx, ny, radius, null)) continue
        }
        grid.move(units, i, nx, ny)
        if (coincidentRetreat) units[i + 2] = Math.atan2(y - ny, x - nx)
        else if (!backing) units[i + 2] = Math.atan2(ny - y, nx - x)
        units[i + 3] = (Math.max(0, units[i + 3]) + (backing ? 12 + speed : speed)) % 12
        break
      }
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

  function inspect(id: number): InspectedTroop | undefined {
    const slot = troopIds.indexOf(id)
    if (slot < 0 || slot >= count) return
    const i = slot * stride
    return { tool: specAt(i).id, hp: health[slot], airborne: airborne.has(i) }
  }

  function snapshot(buffer: ArrayBuffer | undefined): GameSnapshot {
    const byteLength = units.byteLength + troopIds.byteLength
    const storage = buffer?.byteLength === byteLength ? buffer : new ArrayBuffer(byteLength)
    const data = new Float32Array(storage, 0, units.length)
    const identities = new Int32Array(storage, units.byteLength, troopIds.length)
    data.set(units)
    identities.set(troopIds)
    return {
      castAt: { ...castAt }, spawnReadyAt: { ...spawnReadyAt },
      sessionId, hp: hp.slice(), wallHp: wallHp.slice(), data: data.subarray(0, count * stride), troopIds: identities.subarray(0, count), count, hits, tick, impacts: { ...impacts },
      burning: burning.slice(), repairBudget: repairBudget.slice(), repairs, heals, training: training(tick), bolts: archery.bolts.slice(), shells: battery.shells.slice(), arrows: powers.snapshot(),
      unitSpecs, airborne: [...airborne], unitHeals: unitHeals.slice(),
      siteEffects: tactics.snapshot(tick, guards),
      damage: damageEvents.slice(), deflections: deflections.slice(), effects: effects.slice(), erasures: erasures.slice(), guards: guards.map(g => ({ ...g })),
      deaths: deaths.slice(0, deathLength), deathUnits: deathUnits.slice(0, deathLength / deathStride),
      deathPoses: deathPoses.slice(0, deathLength / deathStride * deathPoseStride), casualties, rosterRevision,
    }
  }

  function select(kind: UnitId): void {
    if (!roster || roster.includes(kind)) selected = kind
  }

  return { spawn, erase, select, cast, advance, inspect, snapshot, get cleared() { return cleared } }
}
