import { addCount, type Counts, type HitKind, type Stat } from '../battle-counts.ts'
import { rank } from '../content/training.ts'
import type { Biome } from '../content/biomes.ts'
import { terrainDamage } from '../content/homeland.ts'
import type { Scar } from '../generation/scars.ts'
import { fireballScatter } from '../fireball.ts'
import type { Spell } from '../progression.ts'
import { engagementRadius } from './engagement.ts'
import { marchAngle } from './march.ts'
import { clearCrossing, headOn, jamTicks, squeeze } from './congestion.ts'
import { inWizardRange, magicRange, wizardMaxHp } from '../wizard.ts'
import type { WizardLife } from './wizard-passives.ts'
import { baseDamage, canAttack, faction, soldierRadius } from '../content/battle-rules.ts'
import type { BattleGround } from '../generation/world-settlements.ts'
import type { BattleInput } from './battle-input.ts'
import type { District } from './civilians.ts'
import type { BorderGuard } from './specialists.ts'
import { bodyClass, resolveDamage, resolveGarrisonDamage, type DamageTarget } from '../content/matchups.ts'
import type { BattleUnit, Faction } from '../content/creatures.ts'
import type { Attack, Power, UnitSlot } from '../content/units.ts'
import { actionFrame, boundFlightBowStep, choosePower, createPowers, noTarget, powerCycle, pursuitRange, reachesAir, recordRelease, retreating, searchPowers, strikesInFlight, wallBase, windingUp, type PowerCycle, type Shot } from './powers.ts'
import {
  advanceRun, crossingTicks, damageTicks, healthBarTicks, deathPoseStride, deathStride, deathTicks, deflectionTicks, effectTicks, eraserRadius, isVictory, maxDeaths, passingPosition, powerImpactTicks, radius, stepMs, stride, summonTicks, troopSpacing, unitElevation, vanishTicks,
} from '../world-core.ts'
import type { Arrow, CombatCue, CombatEffect, Damage, Deflection, Erasure, GameSnapshot, GuardSnapshot, Heal, Impact, Impacts, InspectedTroop, Point, PowerImpact, Repair, View } from '../world.ts'
import { moatObstruction, obstruction } from '../terrain.ts'
import { blockedLanding, coincidentRetreatTurns, landingSearch, navigation, retreatAxis, turns, type ActionRange, type Landing } from './navigation.ts'
import type * as Defenses from './defenses.ts'
import { brushSpread, type SpawnPoint } from './stroke.ts'
import type { DemolitionClock } from './demolition-cooldown.ts'
import type { SavedHorde } from './resume-battle.ts'
import { crowdGap, firstIdleTick, idleStep, nextActivity, restPose, type Activity } from './idle.ts'
import { createGrid } from './grid.ts'
import type { AllyFilter, GuardActions } from './guards.ts'
import { isClearing, needsDefenses } from './worker-protocol.ts'
import { repairAllowance, repairInterval } from './support-rules.ts'
import { allyNotice, combatRole, createConditions, front, quickWindup, role, screens, targetBonus } from './tactics.ts'

export type { SavedHorde }

export { engagementRadius }
export const recoveryDelay = Math.round(5000 / stepMs)
type TargetSpec = Pick<BattleUnit, 'body' | 'movement' | 'combatRole'>
const wizardTarget: TargetSpec = { body: { radius, speed: 0, maxHp: wizardMaxHp }, movement: { kind: 'ground' } }

// Infantry count consecutive blocked checks. Archers remember when to keep backing up.
const retreat = -1
const blockedChecks = 3
const guardPriorityRange = 96
const rankOffsets = [0, troopSpacing / 2, -troopSpacing / 2]

function wooden(surface: DamageTarget): boolean {
  return typeof surface !== 'string' && ('wall' in surface ? surface.wall : surface).resistance === 'wood'
}

function hitSound(kind: number | undefined, arrow: boolean, surface: DamageTarget): Impact {
  const claw = kind === role.imp || kind === role.hellhound || kind === role.harpy
  if (typeof surface === 'string') return arrow ? 'arrowArmor' : claw ? 'clawArmor' : 'bladeArmor'
  if (wooden(surface)) return arrow ? 'arrowWood' : claw ? 'clawWood' : 'bladeWood'
  return arrow ? 'arrowStone' : claw ? 'clawStone' : 'bladeStone'
}

type Slots = Partial<Record<UnitSlot, number>>
export type Summons = DemolitionClock & {
  changes: Counts, tick: number, ready: Slots, reserved: Slots, deployed: Slots, castAt: Partial<Record<Spell, number>>
  biomeAt?: (x: number, y: number) => Biome
  output?: Counts
  brush?: import('../brush-metrics.ts').PlacementCounts
  brushErasures?: number
  wizard?: Point
  presence?: import('../town-presence.ts').Presence
  wizardLife?: WizardLife
  worldMagic?: import('./world-magic.ts').SpellField[]
  onHeal?(point: Point, radius: number, amount: number): void
  onFireball?(point: Point, radius: number, damage: number, knockback: number): void
}
type Traveller = {
  slot: UnitSlot, hp: number, hurtTicks: number, shield: number, flying: boolean, facing: number
  remainder?: number, lifespan?: number, recovery?: Float64Array, meals?: number, exposed?: number, summonAge?: number, soaring?: number
}

export function extendField(level: BattleInput, field: BattleGround): BattleInput {
  const streets = level.terrain?.streets
  const terrain = streets && field.terrain ? { ...field.terrain, streets } : field.terrain
  const district = level.district ?? { width: level.width, height: level.height }
  return { ...level, ...field, terrain, district }
}

export function createBattleHorde(level: BattleInput, sessionId: number, defenses: typeof Defenses | undefined, summons?: Summons, origin?: Point) {
  const home = origin ?? { x: 0, y: 0 }
  const worldPoint = (x: number, y: number) => ({ x: home.x + x, y: home.y + y })
  function native(kind: number | undefined, x: number, y: number): boolean {
    const biome = kind && level.homelands[kind]
    return !!biome && biome === (summons?.biomeAt ? summons.biomeAt(home.x + x, home.y + y) : level.biome)
  }
  const wizardRange = (x: number, y: number) => !summons?.wizard || inWizardRange(summons.wizard, worldPoint(x, y), level.abilities)
  const spellRange = (x: number, y: number) => wizardRange(x, y) || summons?.presence?.casts(worldPoint(x, y))
  const inRange = (x: number, y: number) => wizardRange(x, y) || summons?.presence?.covers(home.x + x, home.y + y)
  function record<S extends Stat>(stat: S, id: S extends 'hits' ? HitKind : number) {
    if (summons) addCount(summons.changes, stat + ':' + id, 1)
  }

  const { legacyBrush, legacyInfantry, starter } = level
  const friendly = !!level.town
  // Recruitment, guard movement and combat share these slots across training purchases.
  const posts = [...level.guards]
  const settlementSpecs = [...level.unitSpecs.settlement]
  level = { ...level, guards: posts, unitSpecs: { ...level.unitSpecs, settlement: settlementSpecs } }
  let playerShields = 0
  const { fort } = level
  const trained = (key: string) => rank(level.upgrades, key)
  const castAt: Summons['castAt'] = summons?.castAt ?? {}
  const buildings = [...level.buildings, ...level.towers]
  if (!defenses && needsDefenses(level)) throw new Error('Prepare battle defenses before loading a fortified or defended level.')
  const hp = buildings.map(b => b.maxHp)
  function attach(module: typeof Defenses): ReturnType<typeof Defenses.createBarriers> {
    return module.createBarriers(level, section => routes!.invalidate(undefined, section), () => ({ grid, units, guards, civilians: cleared ? undefined : civilians, radius: i => targetSpec(i).body.radius }))
  }
  let barriers = defenses && attach(defenses)
  let magic: ReturnType<typeof Defenses.createMagic> | undefined
  let nav = navigation(level, ground, visible)
  let routes = defenses?.createDefenseRoutes(level, hp, barriers!, nav)
  let mixedApproach = routes?.mixedApproach ?? nav.reachableApproach

  function expand(field: BattleGround) {
    level = extendField(level, field)
    nav = navigation(level, ground, visible)
    routes = defenses?.createDefenseRoutes(level, hp, barriers!, nav)
    mixedApproach = routes?.mixedApproach ?? nav.reachableApproach
  }

  const tactics = defenses?.createSiteTactics(level, buildings, hp)
  const repairBudget = buildings.map(repairAllowance)
  let repairs: Repair[] = []
  let heals: Heal[] = []
  let maxRadius: number = radius
  const otherBodies = new Map<number, number>()
  const airborne = new Set<number>()
  const grid = createGrid({
    radiusAt: i => targetSpec(i).body.radius,
    maxRadius: () => maxRadius,
    standardOnly: () => otherBodies.size === 0,
    airborne: i => airborne.has(i),
    transparent: i => i !== wizardOffset && specAt(i).art === 'legendary',
  })
  let awaitingRaid = isClearing(level)
  let rallyUntil = 0
  const objectives: Point[] = [...buildings]
  const sizes = level.sites.map(({ radius }) => radius)
  const healingBudget = settlementSpecs.map(spec => spec.body.maxHp)
  const garrison = { posts, settlementSpecs, healingBudget, objectives, sizes }
  let guardState = awaitingRaid ? undefined : defenses?.createGuards(level, hp, grid, clearOfEnemies, releaseTarget, garrison)
  const alarm = guardState && defenses!.createAlarm(level, buildings, hp, barriers!, guardState, grid, retireGuard)
  let guards = guardState?.guards ?? []
  const empty: readonly number[] = []
  const activeObjectives = () => friendly ? empty : guardState?.targets ?? empty

  let soundsEnabled = true
  let impacts: Impacts | undefined
  let impactStart = 0
  function setSounds(enabled: boolean) {
    soundsEnabled = enabled
    if (!enabled) impacts = undefined
  }

  function impact(kind: Impact, x: number, y: number) {
    if (!soundsEnabled) return
    if (!impacts) {
      impactStart = tick
      impacts = {}
    }
    const positions = impacts[kind] ??= []
    // Let distinct fights compete for audibility even when a crowd surrounds one target.
    if (positions.length >= 24) return
    for (let i = 0; i < positions.length; i += 2) {
      if ((positions[i] - x) ** 2 + (positions[i + 1] - y) ** 2 < 64 ** 2) return
    }
    positions.push(x, y)
  }

  const towerMagic = () => !friendly && magic?.active ? magic : undefined
  const border = defenses?.borderDefense(friendly, engage)
  const battery = defenses?.createBattery(level, grid, towerMagic, bombard, tactics!.lava, border!)
  const archery = defenses?.createArchery(level, hp, barriers!, grid, {
    specAt, track, handle: i => handles[i / stride], pace: (x, y) => nav.pace(x, y),
    movementTicks: (handle, tick, ticks) => conditions.movementTicks(handle, tick, ticks),
    elevationOf: i => unitElevation(targetSpec(i).movement, airborne.has(i)), offset: handle => tracked.get(handle),
  }, towerMagic, tactics!.beam, border!)

  function ignite(target: number, x: number, y: number) {
    tactics?.ignite(target, tick, x, y)
  }

  function scorch({ x, y }: Point, range: number, damage: number, shell: boolean) {
    if (border?.active) border.blast({ x, y }, range - radius, damage, shell)
    if (friendly) return
    // Hurt may trigger another grid query and compact the troop array.
    const victims = grid.within(units, x, y, range - radius, 'body').slice().sort((a, b) => b - a)
    for (const i of victims) if (!grid.inAir(i)) hurt(i, damage, undefined, undefined, shell ? false : undefined)
  }

  function bombard(point: Point, range: number, damage: number) {
    impact('blast', point.x, point.y)
    scorch(point, range, damage, true)
  }

  const consequences = {
    damage: (k: number, damage: number, from: Point, kind: 'fire' | 'blast') =>
      strike(k, damage, kind, buildings[k].x, buildings[k].y, from.x, from.y),
    scorch: (point: Point, range: number) => scorch(point, range, 14, false),
    crush: (point: Point, range: number, damage: number) => {
      impact('blast', point.x, point.y)
      scorch(point, range, damage, false)
      const defenders = guardState?.occupancy
      if (!defenders) return
      const { x, y } = point
      for (const i of defenders.grid.within(defenders.units, x, y, range - radius, 'body').slice()) {
        const g = guards[i / 2]
        if (!g.airborne) strike(buildings.length + i / 2, damage, 'blast', g.x, g.y, x, y)
      }
    },
  }
  const perimeters: ReturnType<typeof Defenses.createPerimeter>[] = []
  function troopFormations() {
    return defenses?.createFormations(level, grid, {
      get units() { return units }, get targets() { return targets }, get movement() { return movement },
    }, { point, sizeOf, get clear() { return routes!.clear } })
  }
  let formations = troopFormations()
  const erasures: Erasure[] = []
  const summonedAt = new Map<number, number>()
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
  let marchFacing = new Float32Array(targets.length)
  let turnTicks = new Int8Array(targets.length)
  const mixedPowers = new Map<number, PowerCycle>()
  let health = new Float32Array(targets.length)
  const hurtUntil = new Map<number, number>()
  const structureHitUntil = new Map<number, number>()
  // Last Stand is untrained (0), ready (1), or spent (2). Keep spent charges across purchases.
  let shields = new Uint8Array(targets.length)
  // Only troops targeted by a creature need a handle across dense slot swaps.
  let handles = new Int32Array(targets.length)
  const idlePosts = new Map<number, Point & { first: number, activity?: Activity }>()
  const idleAngles: number[] = []
  let troopIds = new Int32Array(targets.length)
  const tracked = new Map<number, number>()
  let nextHandle = noTarget
  const wizardHandle = --nextHandle
  let wizardOffset = -1
  const landings = new Map<number, Landing>()
  const unitHeals: NonNullable<GameSnapshot['unitHeals']>[number][] = []
  let powerImpacts: PowerImpact[] | undefined
  const recordImpact = (impact: PowerImpact): void => {
    if (powerImpacts?.at(-3)?.tick !== impact.tick) (powerImpacts ??= []).push(impact)
  }
  const powers = createPowers(point, sizeOf, elevationOf, hit, impactArrow, reserveBirth, heal, sweep, native)
  const deployed: Slots = summons?.deployed ?? {}
  const spawnReadyAt: Summons['ready'] = summons?.ready ?? {}
  const cooldowns: Pick<Summons, 'castAt' | 'ready' | 'demolition'> = summons ?? { castAt, ready: spawnReadyAt }
  let selected: UnitSlot | undefined = level.roster ? level.roster[0] : legacyBrush?.infantry ?? starter
  let count = 0
  let tick = 0
  let hits = 0
  let casualties = 0
  let sacrificeLosses = 0, harvestedKills = 0
  let rosterRevision = 0
  let erasedByBrush = 0
  let cleared = isVictory({ hp, guards, awaitingRaid })
  if (level.spells?.size && defenses) magic = spellbook(defenses)

  function combatNearby(player: boolean, p: Point, range: number) {
    if (player) return grid.within(units, p.x, p.y, range, 'body').map(track)
    const occupants = guardState?.occupancy
    return occupants ? occupants.grid.within(occupants.units, p.x, p.y, range, 'body').map(i => buildings.length + i / 2) : []
  }

  function combatHit(k: number, damage: number, from: Point, kind: HitKind, attacker: number | undefined, indirect?: boolean) {
    const p = point(k)
    if (!p) return
    const atHome = attacker === undefined || indirect ? undefined : native(attacker, from.x, from.y)
    if (k < 0) hurt(tracked.get(k)!, damage, undefined, undefined, atHome)
    else strike(k, damage, kind, p.x, p.y, from.x, from.y, undefined, undefined, attacker, atHome)
  }

  let colossi: ReturnType<typeof Defenses.createColossi> | undefined
  function awaken() {
    return colossi ??= defenses!.createColossi({
      get tick() { return tick },
      get units() { return units },
      get player() { return level.unitSpecs.player },
      get barriers() { return barriers },
      get guards() { return guards },
      settlement: settlementSpecs, buildings, wizardHandle, tracked, point, trained,
      sizeOf, airborne: targetAirborne, heal, ignite, knockBack, blind: stunGuard,
      hit: combatHit, nearby: combatNearby, frozen: p => !!magic?.frozen(p),
      slam: (x, y) => impact('slam', x, y),
      gate: (slot, x, y) => {
        if (!arrive(x, y, { slot, flying: false })) return false
        summonedAt.set(troopIds[count - 1], tick)
        record('summoned', level.unitSpecs.player[slot]!.contentId)
        if (summons) addCount(summons.changes, 'army', 1)
        return true
      },
    })
  }
  for (let i = 0; i < guards.length; i++) {
    if (settlementSpecs[i].art === 'legendary' && guards[i].hp) awaken().join(buildings.length + i)
  }

  function strikeGuard(index: number, attack: Attack, from: Point, kind: number, source: BorderGuard) {
    const guard = guards[index]
    if (cleared || !guard.hp) return
    engage()
    const target = buildings.length + index
    const strike = specialists!.borderAttack(source, kind, target, from, attack)
    if (strike) powers.apply(friendly ? faction.enemy : faction.player, strike, from.x, from.y, source.facing,
      target, guard, tick, false, 0, undefined, kind)
  }

  function towerHit(index: number, from: Point, amount?: number, indirect?: boolean) {
    const guard = guards[index]
    if (cleared || !guard.hp) return
    const spec = settlementSpecs[index]
    const damage = amount ?? braced(spec, resolveGarrisonDamage(bodyClass(spec.body)), guard.x, guard.y, from.x, from.y,
      guard.facing, friendly)
    strike(buildings.length + index, damage, amount === undefined ? 'arrow' : 'blast', guard.x, guard.y, from.x, from.y,
      undefined, undefined, undefined, indirect ? undefined : false)
  }

  const military = {
    grid, get units() { return units }, get count() { return count }, get bounds() { return level },
    get defenders() { return cleared ? undefined : guardState?.occupancy },
    friendly, get guards() { return guards }, specs: settlementSpecs, alert: engage, strikeGuard, towerHit, visible, canLand,
    relocate(i: number, x: number, y: number) {
      idlePosts.delete(troopIds[i / stride])
      grid.move(units, i, x, y)
      rosterRevision++
    },
  }
  const civilians = guardState && buildings.length
    ? defenses!.createCivilians(level, buildings, hp, repairBudget, barriers!, military, () => routes!)
    : undefined

  function specialAttacks(module: typeof Defenses) {
    return module.createSpecialists({
      get tick() { return tick },
      get upgrades() { return level.upgrades },
      wizard: wizardHandle, buildings, trained, point, sizeOf, visible, cue, heal, knockBack, friendly,
      aimAt,
      fuseTarget(owner) {
        const i = tracked.get(owner)!
        if (i !== wizardOffset && combatRole(specAt(i)) === role.demolition && !magic?.raised(troopIds[i / stride])) {
          return targets[i / stride]
        }
      },
      timers: conditions.timers, airborne: targetAirborne,
      body: k => k < 0 ? targetSpec(tracked.get(k)!).body : settlementSpecs[k - buildings.length]?.body,
      health: k => k < 0 ? tracked.has(k) ? health[tracked.get(k)! / stride] : 0 : enemyHp(k),
      index: k => k < 0 ? -1 - tracked.get(k)! / stride : k - buildings.length,
      stoneWall: k => k >= wallBase && barriers!.targets[k - wallBase].wall.resistance === 'stone',
      nearby: combatNearby, hit: combatHit,
      shoot: (owner, power, from, k, goal) => powers.apply(owner,
        power, from.x, from.y, 0, k, goal, tick, false, 0, undefined, role.spinecaster),
      blast: ({ x, y }, size) => {
        impact('blast', x, y)
        civilians?.hit(x, y, x, y, size, tick)
      },
    })
  }
  let specialists = defenses && specialAttacks(defenses)

  let neighbors: District[] = []

  function connectNeighbors(districts: District[]) {
    neighbors = districts
    border?.connect(districts)
    civilians?.connect(districts)
  }

  function prepareRaid(module: typeof Defenses) {
    defenses = module
    specialists ??= specialAttacks(module)
    if (level.spells?.size) magic ??= spellbook(module)
    for (let i = 0; i < count * stride; i += stride) {
      if (specAt(i).art === 'legendary') awaken().join(track(i))
    }
    barriers ??= attach(module)
    routes ??= module.createDefenseRoutes(level, hp, barriers, nav)
    mixedApproach = routes.mixedApproach
    formations ??= troopFormations()
    guardState = module.createGuards(level, hp, grid, clearOfEnemies, releaseTarget, garrison)
    guards = guardState.guards
  }

  function raid(module: typeof Defenses, view: View) {
    if (!awaitingRaid) return false
    prepareRaid(module)
    guardState!.enterClearing(tick, units, view, nav.reachableApproach)
    rallyUntil = tick + 42
    awaitingRaid = false
    return true
  }

  function equip(next: BattleInput, session: number, module?: typeof Defenses) {
    // A captured clearing can be loaded without the combat module before the first purchase.
    if (!defenses && module && needsDefenses(next)) {
      defenses = module
      specialists = specialAttacks(module)
    }
    impacts = undefined
    const switched = level.starter !== next.starter
    if (switched || level.upgrades !== next.upgrades || level.bonuses !== next.bonuses) {
      playerShields = 0
      otherBodies.clear()
      maxRadius = radius
      for (let i = 0; i < count; i++) {
        const offset = i * stride
        const original = specAt(offset)
        const slot = switched ? (module ?? defenses)!.swapArmySlot(original.id) : original.id
        const replacement = next.unitSpecs.player[slot]!
        health[i] = Math.ceil(health[i] * replacement.body.maxHp / original.body.maxHp)
        if (switched) {
          units[offset + 5] = slot
          units[offset + 4] = -1
          shields[i] = 0
        }
        if (combatRole(replacement) === role.shieldbearer) {
          playerShields++
          shields[i] ||= rank(next.upgrades, 'humans.infantry.lastStand')
        }
        registerBody(replacement.body.radius)
      }
    }
    if (switched) {
      erasures.length = deathLength = 0
      summonedAt.clear()
      airborne.clear()
      landings.clear()
      magic?.swapCorpses()
    }
    if (friendly && guardState && level.town?.id === next.town?.id) {
      guardState.equip(next)
    }
    const { starter, roster, unitRanks, bonuses, spells, abilities, upgrades } = next
    level = { ...level, starter, roster, unitRanks, bonuses, spells, abilities, upgrades,
      unitSpecs: { player: next.unitSpecs.player, settlement: settlementSpecs } }
    if (formations && !switched) formations.equip(level)
    else formations = troopFormations()
    sessionId = session
    selected = next.starter
    if (level.spells?.size && defenses) magic ??= spellbook(defenses)
  }

  function stunGuard(index: number, ticks: number) {
    const target = buildings.length + index
    const stopped = conditions.timers.stopped
    stopped.set(target, Math.max(stopped.get(target) ?? 0, tick + ticks))
  }

  function spellbook(module: typeof Defenses) {
    return module.createMagic({
      get level() { return level },
      get tick() { return tick },
      get now() { return summons?.tick ?? tick },
      nearby: (p, r) => combatNearby(false, p, r),
      lift: target => {
        if (conditions.timers.lifted.has(target)) return
        conditions.timers.lifted.set(target, tick + 21)
        stunGuard(target - buildings.length, 21)
      },
      get guards() { return guards },
      get barriers() { return barriers },
      buildings, hp, clock: castAt, knockBack, fireball, stun: stunGuard,
      ignite,
      hit: (k, damage, kind, p, source) => strike(k, damage, kind, p.x, p.y, source.x, source.y, faction.player),
      heal: (center, reach, amount) => {
        for (const i of grid.within(units, center.x, center.y, reach, 'body')) {
          if (i !== wizardOffset && health[i / stride] < specAt(i).body.maxHp) heal(track(i), amount)
        }
        if (friendly) for (const target of combatNearby(false, center, reach)) heal(target, amount)
      },
      revive: ({ slot, x, y }) => {
        if (!canSummon(slot) || !arrive(x, y, { slot, flying: false })) return
        const id = troopIds[count - 1]
        if (summons) addCount(summons.changes, 'army', 1)
        summonedAt.set(id, tick)
        return id
      },
      dismiss: id => {
        const index = troopIds.indexOf(id)
        if (index >= 0 && index < count) vanish(index * stride)
      },
    })
  }

  function cast(spell: Spell, target: Point, end?: Point) {
    if (!magic || !spellRange(target.x, target.y) || (end && !spellRange(end.x, end.y))) return false
    return magic.cast(spell, target, end)
  }

  function enemyHp(k: number): number {
    if (k >= wallBase) return barriers!.hp[k - wallBase]
    return k < buildings.length ? hp[k] : guards[k - buildings.length].hp
  }

  function visible(from: Point, x: number, y: number): boolean {
    return !barriers || barriers.clearPath(x, y, from, 0)
  }

  function specAt(i: number) {
    return level.unitSpecs.player[units[i + 5] as UnitSlot]!
  }

  function targetSpec(i: number): TargetSpec {
    return i === wizardOffset ? wizardTarget : specAt(i)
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
    if (target === wizardHandle && summons?.wizard && summons.wizardLife?.vulnerable && summons.wizardLife.hp) {
      return { x: summons.wizard.x - home.x, y: summons.wizard.y - home.y }
    }
    if (!alive(target)) return
    if (target >= 0) return target < wallBase ? objectives[target] : barriers!.sections[target - wallBase]
    const i = tracked.get(target)!
    return { x: units[i], y: units[i + 1] }
  }

  function sizeOf(target: number): number {
    if (target >= 0) return target < wallBase ? sizes[target] : barriers!.sections[target - wallBase].geometry.thickness / 2
    return target === wizardHandle ? radius : specAt(tracked.get(target)!).body.radius
  }

  function reserveBirth(target: number): number | undefined {
    const index = target - buildings.length
    return level.guards[index]?.reserveFor === undefined ? undefined : guards[index].spawnedAt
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

  function inPursuitRange(k: number, squared: number, margin?: number) {
    return !level.roaming || squared <= (engagementRadius + sizes[k] + (margin ?? 0)) ** 2
  }

  function nearestObjective(x: number, y: number, spec: BattleUnit, power: Power, accept?: (target: number) => boolean): number {
    if (friendly) return noTarget
    let building = noTarget, guard = noTarget, hidden = noTarget, hiddenDistance = Infinity
    let buildingDistance = Infinity, guardDistance = Infinity, guardGap = Infinity, guardScore = Infinity
    const airStrike = strikesInFlight(spec.movement)
    const canAimUp = reachesAir(power, spec.movement)
    // All guard targeting bonuses apply within the priority range.
    const guardReach = Math.max(guardPriorityRange, spec.body.radius + power.trigger)
    const kind = combatRole(spec)
    const siege = kind === role.ram || kind === role.catapult || kind === role.demolition
    const candidates = !accept && power.shape === 'single' && tick >= rallyUntil && guardState
      ? guardState.meleeTargets(x, y, engagementRadius) : activeObjectives()
    for (const k of candidates) {
      if (!enemyHp(k)) continue
      const dx = objectives[k].x - x
      const dy = objectives[k].y - y
      const squared = dx * dx + dy * dy
      // Let the raid come into view before the army charges. Troops can still defend their line.
      if (tick < rallyUntil && squared > (level.version >= 23 ? 24 : 100) ** 2) continue
      if (!inPursuitRange(k, squared)) continue
      const site = k < buildings.length
      if (siege && !site) continue
      if (site && squared >= buildingDistance) continue
      if (!site && building >= 0 && squared > (sizes[k] + guardReach) ** 2) continue
      const above = !site && targetAirborne(k)
      if (above && !canAimUp) continue
      if ((!site || power.shape === 'arrow') && !above && !airStrike && kind !== role.lord && kind !== role.catapult && kind !== role.harpy && !visible(objectives[k], x, y)) {
        if (squared < hiddenDistance) {
          hidden = k
          hiddenDistance = squared
        }
        continue
      }
      if (site) {
        // Only a target filter can reject a nearer building because of its intervening wall.
        const candidate = accept ? wallAhead(k, x, y, spec, power) : k
        if (!accept || accept(candidate)) {
          buildingDistance = squared
          building = candidate
        }
      } else {
        const gap = Math.sqrt(squared) - sizes[k]
        const index = k - buildings.length
        const foe = guards[index]
        const bonus = targetBonus(kind, gap, settlementSpecs[index], foe.hp)
        if (gap - bonus < guardScore && (!accept || accept(k))) {
          guardDistance = squared
          guardScore = gap - bonus
          guardGap = gap
          guard = k
        }
      }
    }
    if (!accept && building >= 0) building = wallAhead(building, x, y, spec, power)
    if (building < 0 && guard < 0 && hidden >= 0) {
      const candidate = wallAhead(hidden, x, y, spec, power)
      return !accept || accept(candidate) ? candidate : noTarget
    }
    if (building < 0 || guard < 0) return Math.max(building, guard)
    if (guardScore < guardGap || guardGap <= spec.body.radius + power.trigger) return guard
    if (guardDistance > guardPriorityRange ** 2) return building
    return building < wallBase && buildingDistance <= (sizes[building] + spec.body.radius + power.trigger) ** 2 ? building : guard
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

  function wallAhead(k: number, x: number, y: number, spec: BattleUnit, power: Power): number {
    const siege = routes?.siege
    if (!siege || spec.movement.kind === 'flight' || spec.art === 'legendary') return k
    const section = siege.sectionAhead(x, y, objectives[k], spec.body.radius, power)
    return section < 0 ? k : wallBase + section
  }

  function aimAt(target: number, x: number, y: number): Point | undefined {
    return target >= wallBase && alive(target) ? barriers!.aim(target - wallBase, x, y) : point(target)
  }

  function ground(x: number, y: number, size: number): boolean {
    return !obstruction(level, x, y, size) && !barriers?.blocked(x, y, size) && !magic?.blocked(x, y, size)
  }

  function clearObjectives(x: number, y: number, size: number, self: GuardSnapshot | null, layer?: 'air'): boolean {
    return cleared || !guardState || (routes!.clearSites(x, y, { x, y }, size) && guardState.clearGuards(x, y, size, self, layer))
  }

  function crossesBarrier(x: number, y: number, nx: number, ny: number, size: number): boolean {
    const moats = level.terrain?.moats
    return !!magic?.blocked(nx, ny, size) || !!barriers && !barriers.clearPath(x, y, { x: nx, y: ny }, size)
      || !!(moats && moatObstruction(moats, x, y, nx, ny, size))
  }

  function clearOfEnemies(x: number, y: number, size: number, self: GuardSnapshot | null): boolean {
    return ground(x, y, size) && !(self?.hp && crossesBarrier(self.x, self.y, x, y, size))
      && clearObjectives(x, y, size, self)
  }

  function flightStep(x: number, y: number, size: number): boolean {
    return Math.abs(x) + size <= level.width / 2 && Math.abs(y) + size <= level.height / 2
  }

  function canLand(x: number, y: number, size: number, self: number, crowded = false): boolean {
    return ground(x, y, size) && clearObjectives(x, y, size, null) && (crowded || grid.blocker(units, x, y, self, size) < 0)
  }

  function fireball(center: Point, radius: number, damage: number, force: number, silent?: boolean) {
    if (!silent) summons?.onFireball?.(worldPoint(center.x, center.y), radius, damage, force)
    const scatter = force ? center : undefined
    const survivors: { target: number, distance: number }[] = []
    // Both grids return stable handles, even when a death compacts the army.
    for (const player of [true, false]) {
      if (friendly && !player) continue
      for (const target of combatNearby(player, center, radius)) {
        if (target === wizardHandle || targetAirborne(target)) continue
        const p = point(target)
        if (!p) continue
        if (player) hurt(tracked.get(target)!, damage, undefined, scatter)
        else strike(target, damage, 'fire', p.x, p.y, center.x, center.y, faction.player, scatter)
        if (force && alive(target)) survivors.push({ target, distance: (p.x - center.x) ** 2 + (p.y - center.y) ** 2 })
      }
    }
    // Clear the outer ring first so the inner ranks have room to move.
    survivors.sort((a, b) => b.distance - a.distance)
    for (const { target } of survivors) knockBack(target, center, force)
  }

  function knockBack(target: number, from: Point, distance: number) {
    if (target === wizardHandle || targetAirborne(target)) return
    const body = point(target)
    if (!body) return
    const radius = sizeOf(target)
    const self = target < 0 ? tracked.get(target)! : -1
    const guard = target < 0 ? null : guards[target - buildings.length]
    const colossal = (self >= 0 ? specAt(self) : settlementSpecs[target - buildings.length]).art === 'legendary'
    const angle = Math.atan2(body.y - from.y, body.x - from.x)
    const dx = Math.cos(angle), dy = Math.sin(angle)
    const step = Math.max(1, Math.min(radius, 5))
    let x = body.x, y = body.y
    for (let d = 0; d < distance;) {
      d = Math.min(d + step, distance)
      const nx = Math.fround(body.x + dx * d), ny = Math.fround(body.y + dy * d)
      if (!flightStep(nx, ny, radius)) break
      if (!colossal && (crossesBarrier(x, y, nx, ny, radius)
        || !ground(nx, ny, radius) || !clearObjectives(nx, ny, radius, guard)
        || grid.blocker(units, nx, ny, self, radius) >= 0)) break
      x = nx
      y = ny
    }
    if (self >= 0) {
      idlePosts.delete(troopIds[self / stride])
      grid.move(units, self, x, y)
    } else guardState!.moveGuard(target - buildings.length, x, y)
  }

  function registerBody(size: number) {
    if (size !== radius) {
      otherBodies.set(size, (otherBodies.get(size) ?? 0) + 1)
      maxRadius = Math.max(maxRadius, size)
    }
  }

  function canSummon(slot: UnitSlot, refusals?: { cap?: boolean, cooldown?: boolean }) {
    const spec = level.unitSpecs.player[slot]
    if (!spec) return false
    const pending = summons?.reserved[slot] ?? 0
    if (spec.summonLimit) {
      const room = spec.summonLimit - (deployed[slot] ?? 0) - pending
      if (room <= 0) {
        if (refusals) refusals.cap = true
        return false
      }
      const queue = spec.deathCooldownTicks && cooldowns.demolition && defenses?.recovering(cooldowns, summons?.tick ?? tick)
      if (queue && room <= queue.count) {
        if (refusals) refusals.cooldown = true
        return false
      }
    }
    if (spec.spawnCooldownTicks && (pending || (summons?.tick ?? tick) < (spawnReadyAt[slot] ?? 0))) {
      if (refusals) refusals.cooldown = true
      return false
    }
    return true
  }

  function spawn(sample: SpawnPoint) {
    if (cleared || selected === undefined) return
    const spec = level.unitSpecs.player[selected]!
    const cooldown = spec.spawnCooldownTicks
    if (!canSummon(selected, summons?.brush)) return
    const x = Math.fround(sample.x)
    const y = Math.fround(sample.y)
    if (!inRange(x, y)) {
      if (summons?.brush) summons.brush.range = true
      return
    }
    const size = spec.body.radius
    if (barriers?.protectedArea(x, y, size) && !magic?.portal(x, y)) return
    if (!clearOfEnemies(x, y, size, null)) return
    const overlaps = grid.within(units, x, y, size, 'placement')
    if (overlaps.length) {
      if (sample.automatic || overlaps.some(i => units[i + 5] === selected)) return
      vanishAll(overlaps)
    }
    const i = enlist(selected, x, y)
    summonedAt.set(troopIds[i / stride], tick)
    record('summoned', spec.contentId)
    if (summons?.brush) summons.brush.summoned++
    if (summons) addCount(summons.changes, 'army', 1)
    if (sample.automatic === 'flank' && effects.length < 64) effects.push({ kind: 'wideBrush', x, y, tick })
    if (cooldown) spawnReadyAt[selected] = (summons?.tick ?? tick) + cooldown
    return true
  }

  function reserve(size: number) {
    if (size > targets.length) {
      const grown = new Float32Array(Math.max(targets.length * 2, size) * stride)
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
      const nextFacing = new Float32Array(next.length)
      nextFacing.set(marchFacing)
      marchFacing = nextFacing
      const nextTurns = new Int8Array(next.length)
      nextTurns.set(turnTicks)
      turnTicks = nextTurns
      const nextHealth = new Float32Array(next.length)
      nextHealth.set(health)
      health = nextHealth
      const nextShields = new Uint8Array(next.length)
      nextShields.set(shields)
      shields = nextShields
    }
  }

  function freeOffset() {
    reserve(count + 1)
    return count * stride
  }

  function enlist(slot: UnitSlot, x: number, y: number) {
    const spec = level.unitSpecs.player[slot]!
    registerBody(spec.body.radius)
    const i = freeOffset()
    grid.insert(units, i, x, y)
    if (combatRole(spec) === role.shieldbearer) playerShields++
    units[i + 5] = slot
    movement[count] = 0
    marchFacing[count] = NaN
    turnTicks[count] = 0
    health[count] = spec.body.maxHp
    troopIds[count] = count + rosterRevision + 1
    shields[count] = combatRole(spec) === role.shieldbearer ? trained('humans.infantry.lastStand') : 0
    if (spec.powers.length > 1) mixedPowers.set(i, powerCycle(spec.powers))
    const k = spec.powers.length > 1 ? noTarget : spec.powers[0].shape === 'heal' ? nearestAlly(i, x, y) : nearestObjective(x, y, spec, spec.powers[0])
    targets[count] = k
    const target = point(k)
    units[i + 2] = target ? Math.atan2(target.y - y, target.x - x) : 0
    units[i + 3] = !legacyBrush && combatRole(spec) === role.archer ? -tick - 1 : (count * 5) % 12
    units[i + 4] = -1
    if (spec.art === 'legendary') {
      if (spec.movement.kind === 'flight') airborne.add(i)
      if (defenses) awaken().join(track(i))
    }
    deployed[slot] = (deployed[slot] ?? 0) + 1
    count++
    if (!friendly) alarm?.arrive(tick, x, y, spec.body.radius)
    return i
  }

  // Local target handles belong to the old grid. Carry the soldier, then acquire a new target.
  function arrive(x: number, y: number, soldier: Traveller | { slot: UnitSlot, flying: false, damage?: number, hurtTicks?: number }) {
    const spec = level.unitSpecs.player[soldier.slot]
    if (!spec || !inRange(x, y)) return false
    const size = spec.body.radius
    if (spec.art === 'legendary') {
      if (!flightStep(x, y, size)) return false
    } else {
      if (soldier.flying ? !flightStep(x, y, size) || !clearObjectives(x, y, size, null, 'air')
        : !clearOfEnemies(x, y, size, null)) return false
      if (grid.blocker(units, x, y, -1, size, soldier.flying ? 'air' : undefined) >= 0) return false
    }
    const i = enlist(soldier.slot, x, y)
    if (soldier.hurtTicks && soldier.hurtTicks > 0) hurtUntil.set(i, tick + soldier.hurtTicks)
    if (!('hp' in soldier)) {
      health[i / stride] -= soldier.damage ?? 0
      return true
    }
    health[i / stride] = soldier.hp
    shields[i / stride] = soldier.shield
    units[i + 2] = soldier.facing
    if (soldier.flying) airborne.add(i)
    if (soldier.remainder) conditions.timers.remainders.set(track(i), soldier.remainder)
    if (soldier.soaring && soldier.soaring > 0) conditions.timers.soaring.set(track(i), tick + soldier.soaring)
    if (soldier.summonAge !== undefined) summonedAt.set(troopIds[i / stride], tick - soldier.summonAge)
    if (soldier.meals) conditions.timers.meals.set(track(i), { count: soldier.meals, ready: 0 })
    if (soldier.exposed && soldier.exposed > 0) conditions.timers.marked.set(track(i), tick + soldier.exposed)
    if (soldier.lifespan !== undefined) magic!.inherit(troopIds[i / stride], soldier.lifespan)
    if (soldier.recovery) mixedPowers.get(i)!.readyAt.set(soldier.recovery.map(left => left + tick))
    return true
  }

  function targetBounds() {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const k of activeObjectives()) {
      if (!enemyHp(k)) continue
      const { x, y } = objectives[k], size = sizes[k]
      left = Math.min(left, x - size)
      right = Math.max(right, x + size)
      top = Math.min(top, y - size)
      bottom = Math.max(bottom, y + size)
    }
    return { left, top, right, bottom }
  }

  function targetGap(x: number, y: number, margin?: number) {
    let best = Infinity
    for (const k of activeObjectives()) {
      if (!enemyHp(k)) continue
      const target = objectives[k]
      const squared = (target.x - x) ** 2 + (target.y - y) ** 2
      if (inPursuitRange(k, squared, margin)) best = Math.min(best, Math.sqrt(squared) - sizes[k])
    }
    return best
  }

  function regroup(destination: (x: number, y: number, gap: number) => ((soldier: Traveller) => boolean) | undefined, phase: number) {
    for (let index = count - 1; index >= 0; index--) {
      const i = index * stride
      if (!cleared && !friendly && ((index + phase) % 8 || units[i + 4] !== -1)) continue
      const x = units[i], y = units[i + 1]
      const handle = handles[index]
      if (handle && conditions.stopped(handle, tick)) continue
      const transfer = destination(x, y, cleared || friendly ? Infinity : targetGap(x, y))
      const start = summonedAt.get(troopIds[index])
      if (transfer?.({ slot: specAt(i).id, hp: health[index], hurtTicks: (hurtUntil.get(i) ?? 0) - tick, shield: shields[index], flying: airborne.has(i),
        summonAge: start === undefined ? undefined : tick - start,
        remainder: conditions.timers.remainders.get(handle),
        soaring: (conditions.timers.soaring.get(handle) ?? 0) - tick,
        meals: conditions.timers.meals.get(handle)?.count, exposed: (conditions.timers.marked.get(handle) ?? 0) - tick,
        facing: units[i + 2], lifespan: magic?.lifespan(troopIds[index]), recovery: mixedPowers.get(i)?.readyAt.map(end => end - tick) })) remove(i)
    }
  }

  function recordDeath({ x, y, facing }: Point & { facing: number }, faction: Faction, unit: number, elevation: number, blast: boolean, scatter?: Point): void {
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
    deaths[deathLength + 4] = Number(blast) | (scatter ? fireballScatter : 0)
    const index = deathLength / deathStride
    deathUnits[index] = unit
    deathPoses[index * deathPoseStride] = scatter ? Math.atan2(y - scatter.y, x - scatter.x) : facing
    deathPoses[index * deathPoseStride + 1] = elevation
    deathLength += deathStride
  }

  function removalPose(i: number): Point & { facing: number } {
    const facing = units[i + 2]
    return units[i + 4] < -1
      ? { x: passingPosition(units, i, 0, tick), y: passingPosition(units, i, 1, tick), facing }
      : { x: units[i], y: units[i + 1], facing }
  }

  function engage() {
    // Impacts already in flight can resolve in the same tick as capture.
    if (!cleared) alarm?.alert(tick)
  }

  function hurtByGarrison(target: number, x: number, y: number): void {
    const i = screenTroop(target, x, y)
    if (soundsEnabled) impact('arrowArmor', units[i], units[i + 1])
    if (i !== target) cue('cover', units[i], units[i + 1])
    const spec = targetSpec(i)
    hurt(i, braced(spec, resolveGarrisonDamage(bodyClass(spec.body)), units[i], units[i + 1], x, y,
      units[i + 2], true), undefined, undefined, false)
  }

  function damageNumber(kind: Damage['kind'], x: number, y: number, amount: number, elevation: number, flash?: Faction): void {
    damageEvents.push({ kind, x, y, tick, amount, ...(elevation ? { elevation } : {}),
      ...(amount && flash !== undefined ? { flash } : {}) })
  }

  function hurt(i: number, damage: number, contact?: Point, scatter?: Point, nativeAttack?: boolean): void {
    if (!friendly) engage()
    if (i === wizardOffset && defenses!.phoenixWard(summons!.wizardLife!, summons!.tick)) return
    const index = i / stride
    const elevation = unitElevation(targetSpec(i).movement, airborne.has(i))
    const x = contact?.x ?? units[i], y = contact?.y ?? units[i + 1]
    if (colossi?.shielded(handles[index] || noTarget, units[i], units[i + 1])) damage = Math.ceil(damage / 2)
    if (nativeAttack !== undefined && i !== wizardOffset) {
      const defense = native(combatRole(specAt(i)), units[i], units[i + 1])
      if (defense !== nativeAttack) damage = terrainDamage(conditions.timers.remainders, track(i), damage, nativeAttack, defense)
    }
    const life = health[index]
    const saved = i !== wizardOffset && shields[index] === 1 && damage >= life
    health[index] = saved ? baseDamage : Math.max(0, life - damage)
    const amount = Math.max(0, life - health[index])
    if (i !== wizardOffset && amount > 0 && health[index] > 0) hurtUntil.set(i, tick + healthBarTicks)
    damageNumber('incoming', x, y, amount, elevation, contact ? faction.enemy : undefined)
    if (i === wizardOffset) {
      const wizard = summons!.wizardLife!
      wizard.hp = health[index]
      if (defenses!.reviveWizard(wizard, level.abilities, summons!.tick)) {
        health[index] = wizard.hp
        effects.push({ kind: 'phoenix', x: units[i], y: units[i + 1], tick })
      }
      wizard.recoverAt = summons!.tick + recoveryDelay
      return
    }
    if (saved) {
      shields[index] = 2
      effects.push({ kind: 'shieldWall', x: units[i], y: units[i + 1], tick })
      return
    }
    if (health[index] > 0) return
    const spec = specAt(i)
    if (!magic?.raised(troopIds[index])) colossi?.death(handles[index] || noTarget, units[i], units[i + 1])
    casualties++
    if (magic && !magic.raised(troopIds[index]) && spec.art !== 'legendary') magic.remember(removalPose(i), spec.id)
    record('fallen', spec.contentId)
    if (level.abilities?.has('bloodSacrifice') && !magic?.raised(troopIds[index])) sacrificeLosses++
    if (summons) addCount(summons.changes, 'army', -1)
    const blast = combatRole(spec) === role.demolition
    if ((blast || combatRole(spec) === role.medic) && !magic?.raised(troopIds[index])) {
      if (blast) defenses?.loseDemolition(cooldowns, summons?.tick ?? tick)
      specialists?.death(track(i), combatRole(spec), units[i], units[i + 1], spec.powers[0])
    }
    recordDeath(removalPose(i), faction.player, spec.id, elevation, blast, scatter)
    remove(i)
  }

  function vanish(i: number) {
    if (summons) addCount(summons.changes, 'army', -1)
    const spec = specAt(i)
    const elevation = unitElevation(spec.movement, airborne.has(i))
    const pose = { ...removalPose(i), kind: spec.id, tick }
    erasures.push(elevation ? { ...pose, elevation } : pose)
    remove(i)
  }

  function vanishAll(nearby: number[]): boolean {
    nearby.sort((a, b) => b - a)
    for (const i of nearby) vanish(i)
    return nearby.length > 0
  }

  function erase({ x, y }: Point): boolean {
    if (!inRange(x, y)) return false
    const nearby = grid.within(units, x, y, eraserRadius)
    erasedByBrush += nearby.length
    if (summons && nearby.length) summons.brushErasures = (summons.brushErasures ?? 0) + nearby.length
    return vanishAll(nearby)
  }

  function recallAll() {
    while (count) vanish((count - 1) * stride)
  }

  function strikeDefenders(rings: readonly Scar[]) {
    if (cleared || !defenses) return
    if (defenses.swallowShots(rings, tick, home, powers, archery?.bolts, battery?.shells, level.towers)) rosterRevision++
    if (friendly) return
    const hit = defenses.strikeGuards(rings, home, guards, index => {
      hits++
      record('killed', settlementSpecs[index].contentId)
      if (summons?.output) addCount(summons.output, 'kills:0', 1)
      retireGuard(index)
    })
    if (!hit) return
    rosterRevision++
    engage()
    if (isVictory({ hp, guards, awaitingRaid })) settle()
  }

  function strikeAllies(removeAt: (slot: UnitSlot, x: number, y: number, raised: boolean) => 'fallen' | 'evacuate' | undefined) {
    for (let i = (count - 1) * stride; i >= 0; i -= stride) {
      const result = removeAt(specAt(i).id, home.x + units[i], home.y + units[i + 1], !!magic?.raised(troopIds[i / stride]))
      if (!result) continue
      if (result === 'fallen') casualties++
      remove(i)
    }
  }

  function dismissDistant(abilities?: BattleInput['abilities']) {
    const wizard = summons?.wizard
    if (!wizard || !count) return false
    // Skip the entire dense array when even the far corner is covered.
    const dx = Math.abs(home.x - wizard.x) + level.width / 2
    const dy = Math.abs(home.y - wizard.y) + level.height / 2
    const reach = magicRange(abilities ?? level.abilities) ** 2
    if (dx * dx + dy * dy <= reach) return false
    const before = count
    for (let i = (count - 1) * stride; i >= 0; i -= stride) {
      const x = units[i] + home.x, y = units[i + 1] + home.y
      if ((x - wizard.x) ** 2 + (y - wizard.y) ** 2 > reach && !summons.presence?.covers(x, y)) vanish(i)
    }
    return before !== count
  }

  function settle() {
    awaitingRaid = false
    alarm?.peace(tick)
    hp.fill(0)
    barriers?.collapse()
    for (const guard of guards) guard.hp = 0
    cleared = true
  }

  function remove(i: number): void {
    rosterRevision++
    const index = i / stride
    magic?.forget(troopIds[index])
    idlePosts.delete(troopIds[index])
    summonedAt.delete(troopIds[index])
    const last = --count * stride
    formations?.compact(index, count)
    grid.compact(units, i, last)
    hurtUntil.delete(i)
    const until = hurtUntil.get(last)
    if (until !== undefined) {
      hurtUntil.set(i, until)
      hurtUntil.delete(last)
    }
    const spec = specAt(i)
    if (spec.art === 'legendary') colossi?.leave(handles[index])
    deployed[spec.id]!--
    if (combatRole(spec) === role.shieldbearer) playerShields--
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
    mixedPowers.delete(i)
    if (last !== i) {
      units.copyWithin(i, last, last + stride)
      targets[index] = targets[count]
      movement[index] = movement[count]
      marchFacing[index] = marchFacing[count]
      turnTicks[index] = turnTicks[count]
      health[index] = health[count]
      troopIds[index] = troopIds[count]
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
    troopIds[count] = 0
    units.fill(0, last, last + stride)
  }

  // A ready recruit may reuse a target on the very tick its previous occupant died.
  function releaseTarget(target: number) {
    for (let slot = 0; slot < count; slot++) {
      if (targets[slot] !== target) continue
      targets[slot] = noTarget
      movement[slot] = 0
      const i = slot * stride
      landings.delete(i)
      const cycle = mixedPowers.get(i)
      if (cycle) cycle.searched = false
      const power = movingPower(i)
      if (power.shape !== 'forwardCircle' && windingUp(power, units[i + 4])) units[i + 4] = -1
    }
  }

  function retireGuard(index: number) {
    if (settlementSpecs[index].art === 'legendary') colossi?.leave(buildings.length + index)
    conditions.clear(buildings.length + index)
    guardState!.fallen(index)
    healingBudget[index] = settlementSpecs[index].body.maxHp
  }

  function strike(k: number, damage: number, kind: Exclude<Damage['kind'], 'incoming' | 'sappers'>,
    x: number, y: number, sourceX: number, sourceY: number, flash?: Faction, scatter?: Point, attacker?: number, nativeAttack?: boolean,
  ): void {
    const life = enemyHp(k)
    if (k >= buildings.length && k < wallBase && colossi?.shielded(k, objectives[k].x, objectives[k].y)) damage = Math.ceil(damage / 2)
    const defender = k - buildings.length
    if (nativeAttack !== undefined) {
      const g = guards[defender]
      const defense = !!g && native(combatRole(settlementSpecs[defender]), g.x, g.y)
      damage = terrainDamage(conditions.timers.remainders, k, damage, nativeAttack, defense)
    }
    if (attacker === role.peasant && k < buildings.length && wooden(level.sites[k].material)
      && trained('humans.worker.torches') && (life - damage) * 3 <= buildings[k].maxHp) damage = life
    if (!friendly && attacker === role.hellhound && guards[defender] && trained('demons.fast.execute')) {
      const victim = settlementSpecs[defender]
      const victimRole = combatRole(victim)
      if (life * 100 < victim.body.maxHp * 35 && victim.art !== 'legendary' && victimRole !== role.ram && victimRole !== role.catapult) {
        damage = life
        cue('disrupt', x, y)
      }
    }
    const saved = friendly && life && damage >= life && guards[defender] && !guards[defender].lastStandUsed
      && combatRole(settlementSpecs[defender]) === role.shieldbearer && trained('humans.infantry.lastStand')
    if (saved) {
      guards[defender].lastStandUsed = true
      effects.push({ kind: 'shieldWall', x, y, tick })
    }
    const loss = saved ? Math.max(0, life - baseDamage) : Math.min(life, damage)
    if (life > loss && (k < buildings.length || k >= wallBase)) structureHitUntil.set(k, tick + healthBarTicks)
    if (!loss) return
    if (loss === life) conditions.timers.remainders.delete(k)
    engage()
    hits++
    if (!friendly) {
      record('hits', kind)
      if (summons?.output) addCount(summons.output, 'damage:' + (attacker ?? 0), loss)
    }
    damageNumber(kind, x, y, loss, elevationOf(k), flash)
    if (k >= wallBase) {
      barriers!.damage(k - wallBase, loss, level.abilities, ({ x, y }, amount) => {
        effects.push({ kind: 'sappers', x, y, tick })
        damageNumber('sappers', x, y, amount, 0)
      })
      if (!enemyHp(k)) impact('breach', x, y)
      return
    }
    if (k < buildings.length) {
      hp[k] -= loss
      if (!hp[k]) {
        record('destroyed', level.sites[k].contentId)
        impact('collapse', buildings[k].x, buildings[k].y)
        if (k === fort?.keep) barriers!.collapse('keep')
        else routes?.invalidate(k)
        tactics?.destroy(k, tick, sourceX, sourceY)
      }
    } else {
      const index = k - buildings.length
      const g = guards[index]
      g.hp -= loss
      if (g.hp && attacker !== undefined && g.guardianHunt) guardState?.hunt?.retaliate(g, tick)
      g.hurtUntil = g.hp ? tick + healthBarTicks : undefined
      if (!g.hp) {
        const spec = settlementSpecs[index]
        colossi?.death(k, g.x, g.y)
        if (!friendly) {
          if (magic && spec.art !== 'legendary') magic.rememberEnemy(g, spec)
          record('killed', spec.contentId)
          if (summons?.output) addCount(summons.output, 'kills:' + (attacker ?? 0), 1)
          if (level.abilities?.has('soulHarvest')) harvestedKills++
        }
        const blast = combatRole(spec) === role.demolition
        if (blast && !friendly) specialists!.death(k, role.demolition, g.x, g.y, spec.powers[0])
        if (friendly && spec.powers[0].shape === 'heal' && trained('humans.medic.deathPulse')) {
          healGuardsAround(g, k, spec.powers[0], true)
        }
        recordDeath(g, faction.enemy, index, unitElevation(spec.movement, g.airborne), blast, scatter)
        retireGuard(index)
      }
    }
    if (!friendly && !enemyHp(k) && isVictory({ hp, guards })) {
      cleared = true
      alarm?.peace(tick)
      if (level.cityWall) barriers!.collapse()
    }
  }

  function movingPower(i: number): Power {
    const spec = specAt(i)
    return spec.powers.length === 1 ? spec.powers[0] : spec.powers[mixedPowers.get(i)!.index]
  }

  function guardPower(index: number): Power {
    return settlementSpecs[index].powers[guardState!.mixedPowers.get(index)?.index ?? 0]
  }

  function tryPass(i: number, j: number, dx: number, dy: number, speed: number): boolean {
    const index = i / stride
    const checks = movement[index] + 1
    movement[index] = 0
    const size = specAt(i).body.radius
    const other = specAt(j)
    const power = movingPower(j)
    if (other.body.radius !== size || power.shape !== 'arrow' || airborne.has(j) || units[j + 4] < -1
      || (other.powers.length > 1 && windingUp(power, units[j + 4]))) return false
    // At an intact wall the archers ahead are looking for an opening and cannot fire.
    if (targets[index] < wallBase && units[j + 4] === -1 && movement[j / stride] !== retreat) return false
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
    if (barriers?.blocked(midX, midY, size + diameter / 2)) return false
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

  function deflect(kind: Damage['kind'], x: number, y: number, shot: Arrow | undefined, elevation: number): void {
    damageNumber(kind, x, y, 0, elevation)
    // At most two effects per tick, including when a whole sweep is blocked.
    if (deflections.at(-2)?.tick === tick) return
    deflections.push({ x, y, tick, ...(elevation ? { elevation } : {}),
      ...(shot ? { ricochet: Math.atan2(shot.y - y, shot.x - x) } : {}) })
  }

  function cue(kind: CombatCue, x: number, y: number): void {
    if (cueTick !== tick) {
      cueTick = tick
      cues = 0
    }
    if (cues++ < 3) effects.push({ kind, x, y, tick })
  }

  function suppressed(target: number): number {
    return conditions.stopped(target, tick) ? 0 : 1
  }

  function braced(spec: TargetSpec, damage: number, x: number, y: number, sourceX: number, sourceY: number,
    facing: number, player: boolean, sourceRole?: number): number {
    if (player && combatRole(spec) === role.ram && trained('humans.engineer.roof')) return Math.ceil(damage / 3)
    if (damage && combatRole(spec) === role.shieldbearer && front(sourceX - x, sourceY - y, facing) > 0) {
      cue('cover', x, y)
      if (player && trained('humans.infantry.shieldDurability')) {
        if (sourceRole === role.archer || sourceRole === role.spinecaster) return 0
        return Math.ceil(damage / 4)
      }
      return Math.ceil(damage / 2)
    }
    return damage
  }

  function screenTroop(i: number, x: number, y: number): number {
    if (!playerShields || airborne.has(i) || combatRole(targetSpec(i)) === role.shieldbearer) return i
    const px = units[i], py = units[i + 1]
    for (const j of grid.within(units, px, py, 23)) {
      if (airborne.has(j) || combatRole(targetSpec(j)) !== role.shieldbearer
        || !screens(x, y, px, py, units[j], units[j + 1], units[j + 2], trained('humans.infantry.coverWidth') ? 16 : 7)) continue
      return j
    }
    return i
  }

  function screenedTarget(target: number, x: number, y: number): number {
    if (target < 0) return track(screenTroop(tracked.get(target)!, x, y))
    return target >= buildings.length && target < wallBase
      ? guardState!.screenGuard(target, x, y, friendly ? trained('humans.infantry.coverWidth') : 0) : target
  }

  function impactArrow(shot: Shot, contact: Point | undefined): void {
    const { target, attack, role: kind, x, y } = shot
    if (shot.faction === faction.enemy && magic?.intercept(shot, contact ?? { x: shot.toX, y: shot.toY })) return
    if (kind === role.catapult && !friendly) {
      const p = contact ?? { x: shot.toX, y: shot.toY }
      impact('slam', p.x, p.y)
      if (shot.flaming) awaken().pitch(p)
      if (target >= 0) specialists!.scatter(p, target, attack.damage)
    }
    if (!contact) return
    let primary = target
    const screen = screenedTarget(target, x, y)
    if (screen !== target) {
      const cover = point(screen)!
      if (visible(shot, cover.x, cover.y)) {
        primary = screen
        contact = cover
        cue('cover', cover.x, cover.y)
      }
    }
    hit(primary, attack, contact.x, contact.y, kind, x, y, shot)
  }

  function bodyHit(
    target: number, kind: number | undefined, damage: number, arrow: boolean,
    x: number, y: number, sourceX: number, sourceY: number, facing: number, swing: number, spec: TargetSpec, inFlight: boolean | undefined,
  ): number {
    const incoming = target < 0 || friendly
    const dx = sourceX - x, dy = sourceY - y
    if (arrow) damage = braced(spec, damage, x, y, sourceX, sourceY, facing, incoming, kind)
    if (damage && conditions.marked(target, tick)) damage += Math.ceil(damage / 2)
    if (!damage || target === wizardHandle) return damage
    if (kind === role.crusher) {
      const timers = conditions.timers
      timers.marked.set(target, tick + 36)
      cue('expose', x, y)
      if (!incoming) {
        if (trained('demons.infantry.interrupt') && !inFlight && windingUp(guardPower(target - buildings.length), swing)) {
          stunGuard(target - buildings.length, 9)
          const guard = guards[target - buildings.length]
          guard.runPhase = guard.attackTick = -1
          cue('disrupt', x, y)
        }
      }
    }
    if (incoming) return damage
    if (kind === role.imp && trained('demons.worker.backstab') && front(dx, dy, facing) < -.45 * Math.hypot(dx, dy)) {
      cue('rush', x, y)
      return damage * 2
    }
    if (kind === role.archer && spec.movement.kind === 'flight' && trained('humans.archer.skyHunter')) return damage * 2
    if (kind === role.spinecaster && trained('demons.archer.poison') && combatRole(spec) !== role.ram && combatRole(spec) !== role.catapult) {
      conditions.timers.poisoned.set(target, tick + 60)
    }
    return damage
  }

  function hit(target: number, attack: Attack, x: number, y: number,
    kind: number | undefined, sourceX: number, sourceY: number, shot?: Shot,
  ): void {
    engage()
    const arrow = attack.shape === 'arrow'
    const atHome = shot?.nativeAttack ?? native(kind, sourceX, sourceY)
    if (target < 0) {
      const i = tracked.get(target)!
      const spec = targetSpec(i)
      const surface = bodyClass(spec.body)
      if (soundsEnabled) impact(hitSound(kind, arrow, surface), x, y)
      const base = resolveDamage(attack, surface)
      const damage = bodyHit(target, kind, base, arrow, units[i], units[i + 1], sourceX, sourceY,
        units[i + 2], units[i + 4], spec, airborne.has(i))
      if (damage) hurt(i, damage, attack.shape === 'single' ? { x, y } : undefined, undefined, atHome)
      else deflect('incoming', x, y, shot, elevationOf(target))
      return
    }
    const surface = target >= wallBase ? barriers!.targets[target - wallBase]
      : target < buildings.length ? level.sites[target].material : bodyClass(settlementSpecs[target - buildings.length].body)
    const structure = target < buildings.length || target >= wallBase
    if (soundsEnabled) impact(hitSound(kind, arrow, surface), x, y)
    let damage = resolveDamage(attack, surface, kind, level.upgrades)
    if (structure) {
      if (!damage) structureHitUntil.set(target, tick + healthBarTicks)
    } else {
      const index = target - buildings.length
      const g = guards[index]
      damage = bodyHit(target, kind, damage, arrow, g.x, g.y, sourceX, sourceY, g.facing, g.attackTick,
        settlementSpecs[index], g.airborne)
    }
    if (damage) strike(target, damage, arrow ? 'arrow' : 'melee', x, y, sourceX, sourceY,
      attack.shape === 'single' ? faction.player : undefined, undefined, kind, atHome)
    else if (shot?.flaming) damageNumber('arrow', x, y, 0, elevationOf(target))
    else deflect(arrow ? 'arrow' : 'melee', x, y, shot, elevationOf(target))
    if (kind === role.harpy && !friendly && !structure && trained('demons.flier.abduction')) {
      specialists!.abduct(target, { x, y })
    }
    if (shot?.flaming && kind === role.archer && target < buildings.length) ignite(target, sourceX, sourceY)
    if (kind === role.ram && structure && enemyHp(target) && trained('humans.engineer.silence')) {
      const quiet = archery?.suppress(target, tick + 48)
      if (battery?.suppress(target, tick + 48) || quiet) cue('disrupt', x, y)
    }
  }

  function heal(target: number, amount: number): void {
    const goal = point(target)!
    if (target < 0) {
      const i = tracked.get(target)!
      const slot = i / stride
      amount = Math.min(amount, specAt(i).body.maxHp - health[slot])
      health[slot] += amount
      if (amount > 0) hurtUntil.set(i, tick + healthBarTicks)
    } else {
      amount = restoreDefender(target - buildings.length, amount)
    }
    if (amount > 0) unitHeals.push({ x: goal.x, y: goal.y, amount, tick, faction: target < 0 ? faction.player : faction.enemy })
  }

  function restoreDefender(index: number, amount: number): number {
    const guard = guards[index]
    const restored = Math.min(amount, settlementSpecs[index].body.maxHp - guard.hp, healingBudget[index])
    guard.hp += restored
    if (restored > 0) guard.hurtUntil = tick + healthBarTicks
    healingBudget[index] -= restored
    return restored
  }

  function healGuardsAround(from: Point, exclude: number, power: Extract<Power, { shape: 'heal' }>, pulse: boolean) {
    for (const target of combatNearby(false, from, power.trigger)) {
      const guard = guards[target - buildings.length]
      if (target === exclude || guard === from || !guard.hp || !wounded(target) || !visible(from, guard.x, guard.y)) continue
      heal(target, power.amount)
      if (!pulse) break
    }
  }

  function sweep(
    owner: Faction, x: number, y: number, center: Point, attack: Extract<Attack, { shape: 'forwardCircle' }>, edge: 'body' | undefined, kind: number | undefined,
  ): void {
    const range = attack.areaRadius
    impact('slam', center.x, center.y)
    if (kind === role.maw) cue('disrupt', center.x, center.y)
    if (owner === faction.enemy) {
      const source = { x, y }
      const reach = edge === 'body' ? range : range - radius
      const victims = grid.within(units, center.x, center.y, reach, 'body').slice().sort((a, b) => b - a)
      for (const i of victims) {
        const px = units[i], py = units[i + 1]
        if (airborne.has(i) || !visible(source, px, py)) continue
        const victim = targetSpec(i)
        let damage = resolveDamage(attack, bodyClass(victim.body))
        if (damage && conditions.marked(handles[i / stride], tick)) damage += Math.ceil(damage / 2)
        if (damage) hurt(i, damage, undefined, undefined, native(kind, x, y))
        else deflect('incoming', px, py, undefined, 0)
      }
      return
    }
    if (civilians?.hit(x, y, center.x, center.y, range, tick)) engage()
    for (const k of activeObjectives()) {
      const goal = objectives[k]
      if (enemyHp(k) && !targetAirborne(k)
        && (center.x - goal.x) ** 2 + (center.y - goal.y) ** 2 <= (range + sizes[k]) ** 2 && visible(goal, x, y)) {
        hit(k, attack, goal.x, goal.y, kind, x, y)
      }
    }
  }

  function playerRelease(i: number, kind: number, power: Power, target: number, goal: Point | undefined, elevation: number,
    notify?: (effect: PowerImpact) => void): void {
    const x = units[i], y = units[i + 1], facing = units[i + 2]
    let strike = power
    if (kind === role.knight || kind === role.maw || kind === role.spinecaster || kind === role.crusher
      || kind === role.harpy || kind === role.demolition || kind === role.medic) {
      const released = specialists!.release(track(i), kind, target, { x, y }, facing, power)
      if (!released) return
      strike = released
    }
    const flaming = kind === role.catapult ? !!trained('humans.flier.burningShots')
      : kind === role.archer && target >= 0 && target < buildings.length && !!level.sites[target].material.ignition
        && !!trained('humans.archer.fireArrows')
    powers.apply(faction.player, strike, x, y, facing, target, goal, tick, flaming, elevation, undefined, kind, notify)
    if (kind === role.harpy && target >= buildings.length && target < wallBase && !enemyHp(target)
      && trained('demons.flier.takeoff')) {
      const size = specAt(i).body.radius
      if (clearObjectives(x, y, size, null, 'air') && grid.blocker(units, x, y, i, size, 'air') < 0) {
        airborne.add(i)
        conditions.timers.soaring.set(track(i), tick + 30)
      }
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
        if (airborne.has(k) || grid.transparent(k)) continue
        if (movingPower(k).shape !== 'arrow' || movement[k / stride] === retreat) return false
      }
    }
    return true
  }

  function crossRanks(i: number, nx: number, ny: number, dx: number, dy: number, length: number) {
    grid.move(units, i, nx, ny)
    units[i + 2] = Math.atan2(dy, dx)
    units[i + 3] = -length
    units[i + 4] = -1 - tick
  }

  function leap(i: number, target: number, gap: number, size: number): boolean {
    const prey = target - buildings.length
    if (gap <= 2 * size || gap > 36 || !guards[prey]?.hp || guards[prey].hp >= settlementSpecs[prey].body.maxHp) return false
    const x = units[i], y = units[i + 1]
    const length = gap - 1
    const fraction = length / (gap + size + sizeOf(target))
    const dx = (guards[prey].x - x) * fraction, dy = (guards[prey].y - y) * fraction
    const nx = Math.fround(x + dx), ny = Math.fround(y + dy)
    if (!canLand(nx, ny, size, i) || crossesBarrier(x, y, nx, ny, size)) return false
    for (let d = size; d < length; d += size) {
      if (!clearOfEnemies(x + dx * d / length, y + dy * d / length, size, null)) return false
    }
    cue('rush', x, y)
    crossRanks(i, nx, ny, dx, dy, length)
    return true
  }

  function joinRank(i: number, j: number, target: number, range: number, bow: Extract<Power, { shape: 'arrow' }>): boolean {
    const radius = specAt(i).body.radius
    const other = specAt(j)
    if (other.body.radius !== radius || movingPower(j).shape !== 'arrow' || units[j + 4] < 0 || targets[j / stride] !== target) return false
    const goal = objectives[target]
    const spacing = 2 * radius + (troopSpacing - 2 * soldierRadius)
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
        if (barriers?.blocked(nx, ny, 2 * spacing)) continue
        if (Math.abs(nx) > level.width / 2 - radius || Math.abs(ny) > level.height / 2 - radius) continue
        const dx = nx - x, dy = ny - y
        const length = Math.hypot(dx, dy)
        if (!clearPassage(x, y, dx, dy, length, radius)) continue
        crossRanks(i, nx, ny, dx, dy, length)
        return true
      }
    }
    return false
  }

  function troopPassage(x: number, y: number, end: Point, size: number): boolean {
    return nav.clear(x, y, end, size) && !crossesBarrier(x, y, end.x, end.y, size)
      && !obstruction(level, end.x, end.y, size) && (!guardState || (routes!.clearSites(x, y, end, size)
        && guardState.clearGuards(end.x, end.y, size, null, undefined)
        && !guardState.occupiedByNeighbor(neighbors, end, size)))
  }

  function exchange(i: number, j: number, destination: Point): boolean {
    const index = j / stride
    if (targets[index] === targets[i / stride] || units[j + 4] !== -1 || units[j + 3] >= 0
      || tick + units[j + 3] < jamTicks || movement[index] === retreat || specAt(j).movement.kind === 'flight'
      || (handles[index] && !suppressed(handles[index]))) return false
    const x = units[i], y = units[i + 1], nx = units[j], ny = units[j + 1]
    const other = aimAt(targets[index], nx, ny)
    if (!other || !headOn({ x, y }, destination, { x: nx, y: ny }, other)) return false
    const size = specAt(i).body.radius, otherSize = specAt(j).body.radius
    const larger = Math.max(size, otherSize)
    const start = size > otherSize ? i : j
    const end = size > otherSize ? j : i
    if (size !== otherSize && grid.within(units, units[end], units[end + 1], larger, 'placement').some(k => k !== i && k !== j)) return false
    if (!clearCrossing(units[start], units[start + 1], units[end], units[end + 1],
      (px, py) => troopPassage(units[start], units[start + 1], { x: px, y: py }, larger))) return false
    const length = Math.hypot(nx - x, ny - y)
    crossRanks(i, nx, ny, nx - x, ny - y, length)
    crossRanks(j, x, y, x - nx, y - ny, length)
    return true
  }

  function guardPassage(from: Point, x: number, y: number, size: number): boolean {
    return !magic?.blocked(x, y, size) && guardActions.clearMarch(from.x, from.y, { x, y }, size)
  }

  const guardActions: GuardActions = {
    timers: conditions.timers,
    get neighbors() { return border?.rivals ?? [] },
    get attackerCount() { return friendly ? 0 : count },
    get wizardOffset() { return wizardOffset },
    get clearSites() { return routes!.clearSites },
    clearMarch: (x, y, goal, size) => nav.clear(x, y, goal, size) && barriers!.guardPath(x, y, goal, size)
      && routes!.clearSites(x, y, goal, size),
    ground,
    clearPassage: guardPassage,
    clear: (x, y, size, self, layer) => layer === 'air'
      ? flightStep(x, y, size) && clearObjectives(x, y, size, self, 'air')
      : guardPassage(self, x, y, size) && guardState!.clearGuards(x, y, size, self, undefined),
    land: (x, y, size, self) => ground(x, y, size) && clearObjectives(x, y, size, self),
    troopOffset: target => tracked.get(target)!,
    gallop: (index, x, y) => specialists!.gallop(buildings.length + index, x, y),
    charging: (index, x, y, dx, dy) => specialists!.charging(buildings.length + index, x, y, dx, dy, 0),
    stomp: (index, before, after) => awaken().stomp(buildings.length + index, before, after),
    priority: (kind, gap, i) => targetBonus(kind, gap, targetSpec(i), health[i / stride]),
    paceFor: index => !friendly && magic?.frozen(guards[index]) ? 0 : suppressed(buildings.length + index),
    cue: (x, y) => cue('rush', x, y),
    visible, track, handle: i => handles[i / stride], troopRadius: i => targetSpec(i).body.radius, healingBudget, point, size: sizeOf, wounded,
    get pace() { return nav.pace },
    get flightLanding() { return nav.flightLanding },
    get dryLanding() { return nav.dryLanding },
    airborne: targetAirborne,
    engage,
    get approach() { return routes!.guardApproach },
    get reachable() { return routes!.guardApproach },
    apply: (index, power, target, goal) => {
      if (settlementSpecs[index].art === 'legendary') return awaken().release(buildings.length + index)
      const { x, y, facing, airborne } = guards[index]
      const spec = settlementSpecs[index]
      if (friendly && power.shape === 'heal' && trained('humans.medic.secondAlly')) {
        healGuardsAround(guards[index], target, power, false)
      }
      const released = specialists!.release(buildings.length + index, combatRole(spec), target, guards[index], facing, power)
      if (!released) return
      powers.apply(faction.enemy, released, x, y, facing, target, goal, tick, false,
        unitElevation(spec.movement, airborne), 'body', combatRole(spec),
        spec.powers.length > 1 ? recordImpact : undefined)
    },
  }

  function advanceMixed(i: number, spec: BattleUnit, cycle: PowerCycle): boolean {
    const x = units[i], y = units[i + 1], slot = i / stride
    const canAim = (power: Power, tx: number, ty: number, size: number, range: number, clear: boolean, backing: boolean) => {
      const gap = Math.hypot(tx - x, ty - y) - size - spec.body.radius
      return gap <= range && !retreating(power, gap, backing) && (clear || visible({ x: tx, y: ty }, x, y))
    }
    const canTarget = (power: Power, target: number, goal: Point, backing: boolean) => {
      const above = targetAirborne(target)
      if (above && power.shape !== 'heal' && !reachesAir(power, spec.movement)) return false
      return canAim(power, goal.x, goal.y, sizeOf(target), power.trigger,
        target >= wallBase || above || (strikesInFlight(spec.movement) && airborne.has(i)), backing)
    }
    const release = (power: Power, target: number, goal: Point | undefined) => {
      recordRelease(cycle, power, tick)
      const elevation = unitElevation(spec.movement, airborne.has(i))
      playerRelease(i, combatRole(spec), power, target, goal, elevation, recordImpact)
    }

    const current = spec.powers[cycle.index]
    const target = targets[slot]
    const frame = units[i + 4]
    const airStrike = strikesInFlight(spec.movement)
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
    const valid = (power: Power, target: number) => alive(target)
      && (power.shape === 'heal' ? wounded(target) : !targetAirborne(target) || reachesAir(power, spec.movement))
    const canStart = (power: Power, index: number, target: number) => {
      if ((!airStrike || power.shape === 'heal') && airborne.has(i) || !valid(power, target)) return false
      const backing = cycle.index === index && movement[slot] === retreat && targets[slot] === target
      return canTarget(power, target, aimAt(target, x, y)!, backing)
    }
    const choice = choosePower(cycle, spec.powers, tick, search, (power, index) => {
      if ((!airStrike || power.shape === 'heal') && airborne.has(i)) return noTarget
      if (power.shape === 'heal') {
        return nearestAlly(i, x, y, (ax, ay, size, hurt) => hurt && canAim(power, ax, ay, size, power.trigger, false, false),
          allies ??= grid.within(units, x, y, allyNotice))
      }
      return nearestObjective(x, y, spec, power, k => canStart(power, index, k))
    }, (power, index) => {
      if (power.shape === 'heal') {
        return nearestAlly(i, x, y, (ax, ay, size, hurt) => hurt && (spec.movement.kind === 'flight'
          || !!mixedApproach(x, y, { x: ax, y: ay }, radius,
            { range: pursuitRange(power, size + radius, power.trigger, Math.hypot(ax - x, ay - y), false) })),
          allies ??= grid.within(units, x, y, allyNotice))
      }
      return nearestObjective(x, y, spec, power, candidate => {
        if (spec.movement.kind === 'flight' || candidate >= wallBase) return true
        const goal = aimAt(candidate, x, y)!
        const backing = cycle.index === index && movement[slot] === retreat && target === candidate
        const range = pursuitRange(power, sizeOf(candidate) + radius, power.trigger, Math.hypot(goal.x - x, goal.y - y), backing)
        return !!mixedApproach(x, y, goal, radius, { range })
      })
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
      if (power.shape !== 'heal') engage()
      const goal = aimAt(choice.target, x, y)!
      units[i + 2] = Math.atan2(goal.y - y, goal.x - x)
      const running = frame === -1 && units[i + 3] >= 0
      if (units[i + 3] < 0) units[i + 3] = 0
      const quick = quickWindup(combatRole(spec), running)
      units[i + 4] = Math.min(Math.max(0, actionFrame(power) - 1), quick)
      if (quick) cue('rush', x, y)
      if (power.shape !== 'heal' && airStrike && clearObjectives(x, y, radius, null, 'air')
        && grid.blocker(units, x, y, i, radius, 'air') < 0) {
        if (!airborne.has(i)) cycle.takeoff = { x, y }
        airborne.add(i)
      }
      movement[slot] = 0
      if (actionFrame(power) === 0) release(power, choice.target, goal)
      return true
    }
    const goal = units[i + 4] >= 0 && aimAt(choice.target, x, y)
    if (goal && units[i + 4] + 1 < power.ticks && canTarget(power, choice.target, goal, false)) {
      units[i + 4]++
      if (airStrike && units[i + 4] >= power.impactTick + 4 && canLand(x, y, radius, i)) airborne.delete(i)
      return true
    }
    units[i + 4] = -1
    return false
  }

  // Colossi travel over the battlefield without joining either movement queue.
  function marchColossus(i: number, spec: BattleUnit, goal: Point, pace: number) {
    const x = units[i], y = units[i + 1]
    const dx = goal.x - x, dy = goal.y - y
    const distance = Math.hypot(dx, dy)
    if (distance < .001) {
      if (units[i + 3] >= 0) units[i + 3] = -tick
      return
    }
    const direction = Math.atan2(dy, dx)
    const facing = combatRole(spec) === role.lord ? defenses!.turnLord(units[i + 2], direction) : direction
    units[i + 2] = facing
    const step = Math.min(distance, pace)
    const nx = Math.fround(x + dx * step / distance), ny = Math.fround(y + dy * step / distance)
    if (facing !== direction || !flightStep(nx, ny, spec.body.radius)) {
      if (units[i + 3] >= 0) units[i + 3] = -tick
      return
    }
    grid.move(units, i, nx, ny)
    const phase = units[i + 3]
    units[i + 3] = advanceRun(phase, step, spec.runPhasePerUnit)
    if (combatRole(spec) === role.lord && !cleared) colossi?.stomp(track(i), phase, units[i + 3])
  }

  function idle(i: number, x: number, y: number, spec: BattleUnit) {
    const size = spec.body.radius
    units[i + 4] = -1
    const phase = units[i + 3]
    if (phase >= 0) units[i + 3] = -tick
    const colossus = spec.art === 'legendary'
    if (colossus && spec.movement.kind === 'flight') airborne.add(i)
    else if (airborne.has(i)) {
      if (!canLand(x, y, size, i)) return
      airborne.delete(i)
      landings.delete(i)
    }
    const id = troopIds[i / stride]
    let home = idlePosts.get(id)
    if (!home) {
      const crowded = !cleared && !colossus && grid.blocker(units, x, y, i, size + crowdGap) >= 0
      home = { x, y, first: crowded ? firstIdleTick(id, tick) : tick }
      idlePosts.set(id, home)
    }
    if (tick < home.first) return
    if (!home.activity || tick >= home.activity.until) {
      idleAngles.length = 0
      if (!colossus) {
        for (const j of grid.within(units, x, y, size + crowdGap, 'body')) {
          if (j !== i && !airborne.has(j) && !grid.transparent(j)) idleAngles.push(Math.atan2(units[j + 1] - y, units[j] - x))
        }
      }
      home.activity = nextActivity(home, { x, y }, id, tick, home.activity, cleared ? 'survivor' : 'troop', idleAngles)
    }
    const { walk: goal, start } = home.activity
    if (!goal || tick < start) return
    if (colossus) {
      units[i + 3] = phase
      marchColossus(i, spec, goal, goal.pace)
      return
    }
    if (tick > start && phase < 0) return
    const step = idleStep(x, y, goal)
    if (!step) return
    const nx = Math.fround(step.x), ny = Math.fround(step.y)
    if (crossesBarrier(x, y, nx, ny, size) || !clearOfEnemies(nx, ny, size, null) || grid.blocker(units, nx, ny, i, size) >= 0) return
    const dx = goal.x - x, dy = goal.y - y
    const neighbor = grid.blocker(units, nx, ny, i, size + 4)
    if (neighbor >= 0) {
      // Allow nearly tangential steps along a neighbor's footprint.
      const rx = units[neighbor] - x, ry = units[neighbor + 1] - y
      if ((nx - x) * rx + (ny - y) * ry > .25 * step.length * Math.hypot(rx, ry)) return
    }
    grid.move(units, i, nx, ny)
    marchFacing[i / stride] = NaN
    units[i + 2] = Math.atan2(dy, dx)
    units[i + 3] = advanceRun(phase, step.length, spec.runPhasePerUnit)
  }

  // Expose one world-space player to each district only during enemy targeting and impacts.
  // The handle survives windups and arrows, while the spare slot stays outside the army.
  function exposeWizard() {
    const life = summons?.wizardLife, wizard = summons?.wizard
    if (!life?.vulnerable || !life.hp || !wizard || awaitingRaid) return
    const x = Math.fround(wizard.x - home.x), y = Math.fround(wizard.y - home.y)
    const hunt = guardState?.hunt
    const hunting = hunt?.update(wizard, home, military, neighbors)
    if (alarm) {
      if (alarm.arrive(tick, x, y, radius)) life.recoverAt = summons.tick + recoveryDelay
      if (!alarm.wartime && !hunting) return
    }
    wizardOffset = freeOffset()
    tracked.set(wizardHandle, wizardOffset)
    handles[count] = wizardHandle
    health[count] = life.hp
    units[wizardOffset + 3] = units[wizardOffset + 4] = -1
    grid.insert(units, wizardOffset, x, y)
  }

  function hideWizard() {
    if (wizardOffset < 0) return
    if (guardState?.locked.includes(wizardHandle)) summons!.wizardLife!.recoverAt = summons!.tick + recoveryDelay
    grid.remove(units, wizardOffset)
    handles[wizardOffset / stride] = 0
    tracked.delete(wizardHandle)
    wizardOffset = -1
  }

  function rewardDeaths() {
    if (summons?.wizardLife && summons.wizard) {
      const { wizard } = summons
      defenses!.harvestDeaths(summons.wizardLife, summons.tick, level, castAt, harvestedKills, sacrificeLosses, kind => {
        effects.push({ kind, x: wizard.x - home.x, y: wizard.y - home.y, tick })
      })
    }
    harvestedKills = sacrificeLosses = 0
  }

  function phoenix() {
    if (cleared || friendly || !summons?.wizard || !guardState) return
    const x = summons.wizard.x - home.x, y = summons.wizard.y - home.y
    for (const index of guardState.active) {
      const guard = guards[index]
      if ((guard.x - x) ** 2 + (guard.y - y) ** 2 <= defenses!.phoenixRadius ** 2) {
        strike(buildings.length + index, guard.hp * 2, 'fire', guard.x, guard.y, x, y)
      }
    }
    if (harvestedKills) rewardDeaths()
  }

  function advanceMilitary(): void {
    resolveCombat()
    specialists?.detonate()
    if (sacrificeLosses || harvestedKills) rewardDeaths()
    routes?.finishTick()
    dismissDistant()
  }

  function resolveCombat(): void {
    tick++
    magic?.advance()
    // Bound the backlog if the main thread stops returning snapshot buffers.
    if (impacts && tick - impactStart >= effectTicks) impacts = undefined
    for (const [id, start] of summonedAt) {
      if (tick - start >= summonTicks) summonedAt.delete(id)
    }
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
    specialists?.advance()
    if (cleared) {
      tactics?.advance(tick, consequences)
      for (let i = 0; i < count * stride; i += stride) {
        if (!handles[i / stride] || !conditions.stopped(handles[i / stride], tick)) idle(i, units[i], units[i + 1], specAt(i))
      }
      return
    }
    if (!friendly) {
      exposeWizard()
      colossi?.advance()
    }
    if (guardState) {
      defenses!.advanceGuards(level, guardState, units, grid, guardActions, tick, alarm?.wartime ?? false)
    }
    if (!friendly || border?.active || battery?.shells.length || archery?.bolts.length) {
      battery?.advance(tick, hp, units)
      archery?.advance(tick, units, hurtByGarrison, (i, damage) => hurt(i, damage, undefined, undefined, false))
    }
    tactics?.advance(tick, consequences)
    magic?.freezeArrows(powers.flights)
    powers.land(tick)
    specialists?.detonate()
    hideWizard()
    if (!cleared && !friendly) colossi?.reinforce()
    if (cleared || summons?.wizardLife?.hp === 0) return
    for (const k of activeObjectives()) {
      if (!enemyHp(k)) continue
      const perimeter = perimeters[k] ??= defenses!.createPerimeter(sizes[k] + radius + legacyInfantry.trigger)
      perimeter.update(grid, units, objectives[k].x, objectives[k].y)
    }
    formations?.advance(count, tick)
    for (let i = 0; i < count * stride; i += stride) {
      advanceSoldier(i)
      if (cleared) return
    }
    // Resolve support after damage so demolition on a deployment or repair tick wins.
    if (alarm?.advance(tick, units, friendly ? 0 : count, guardActions, neighbors) === 'victory' && !friendly) settle()
    if (defenses && tick % repairInterval === 0) {
      repairs = defenses.repairBuildings(level, buildings, hp, repairBudget, tick)
      heals = defenses.healGuards(level, hp, guards, restoreDefender, tick)
    }

    function advanceSoldier(i: number): void {
      const x = units[i]
      const y = units[i + 1]
      const index = i / stride
      const previousSwing = units[i + 4]
      const pendingTurn = turnTicks[index]
      turnTicks[index] = 0
      if (previousSwing !== -1) marchFacing[index] = NaN
      if (previousSwing < -1) {
        if (tick + units[i + 4] + 1 < crossingTicks(units[i + 3])) return
        units[i + 4] = -1
        units[i + 3] = 0
      }
      let speedFactor = handles[index] ? suppressed(handles[index]) : 1
      if (!speedFactor) return
      const spec = specAt(i)
      const kind = combatRole(spec)
      const { body, movement: travel, powers: unitPowers } = spec
      const mixed = unitPowers.length > 1 ? mixedPowers.get(i)! : undefined
      if (mixed && advanceMixed(i, spec, mixed)) return
      const attack = unitPowers[mixed?.index ?? 0]
      if (kind === role.hellhound && trained('demons.fast.sprint')) {
        const prey = targets[index] - buildings.length
        if (guards[prey]?.hp && guards[prey].hp < settlementSpecs[prey].body.maxHp) {
          speedFactor *= 1.5
          if (previousSwing === -1 && (index + tick) % 12 === 0) cue('rush', x, y)
        }
      }
      const radius = body.radius
      const flying = travel.kind === 'flight'
      const airStrike = strikesInFlight(travel)
      if (airStrike && units[i + 4] >= attack.impactTick) {
        const swing = ++units[i + 4]
        if (swing >= attack.impactTick + 4 && airborne.has(i) && (kind === role.judge || canLand(x, y, radius, i))) airborne.delete(i)
        if (swing < attack.ticks) return
        units[i + 4] = -1
      }
      const check = (index + tick) % 4 === 0
      const infantry = !legacyBrush && (kind === role.imp || kind === role.peasant || kind === role.shieldbearer)
      const slowCheck = (index + tick) % 12 === 0
      const previousTarget = targets[index]
      let target = previousTarget
      if (!mixed) {
        if (attack.shape === 'heal' && units[i + 4] >= actionFrame(attack)) {
          if (++units[i + 4] === attack.ticks - 1) {
            units[i + 4] = -1
            targets[index] = nearestAlly(i, x, y)
          }
          return
        }
        const watchGuards = attack.shape === 'arrow' && guards.length > 0
        const lost = target !== noTarget && (!alive(target)
          || (attack.shape !== 'heal' && targetAirborne(target) && !reachesAir(attack, travel)))
        const scan = check && (!infantry || slowCheck || target < 0 || target >= buildings.length || guardState?.active.length
          || (objectives[target].x - x) ** 2 + (objectives[target].y - y) ** 2 <= (128 + sizes[target]) ** 2)
        if (lost || (scan && (units[i + 4] < 0 || watchGuards || target >= wallBase))) {
          const next = attack.shape === 'heal' ? nearestAlly(i, x, y) : nearestObjective(x, y, spec, attack)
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
            if (spec.art === 'legendary') {
              awaken().release(track(i))
              if (airStrike) airborne.delete(i)
            } else playerRelease(i, kind, attack, target, undefined, 0)
            if (cleared) return
          }
          if (kind === role.lord && defenses!.lordAdvance(attack, swing)) {
            if (check && target === noTarget) target = targets[index] = nearestObjective(x, y, spec, attack)
            const destination = point(target)
            if (destination) marchColossus(i, spec, destination, body.speed * speedFactor)
            else if (units[i + 3] >= 0) units[i + 3] = -tick
          }
          if (swing < attack.ticks - 1) return
          units[i + 4] = -1
          return
        }
      }
      const wall = target >= wallBase ? barriers!.sections[target - wallBase] : undefined
      const goal = target >= 0 ? (wall ?? objectives[target]) : point(target)
      const attacksInAir = airStrike && attack.shape !== 'heal'
      if (attacksInAir && goal && units[i + 4] <= 0 && !airborne.has(i) && (kind === role.judge
        || clearObjectives(x, y, radius, null, 'air') && grid.blocker(units, x, y, i, radius, 'air') < 0)) airborne.add(i)
      const inFlight = flying && airborne.has(i)
      const previousLanding = inFlight ? landings.get(i) : undefined
      let landing: Point | undefined
      if (!goal && inFlight && mixed?.takeoff) {
        const choice = nav.dryLanding(x, y, mixed.takeoff, radius, tick, mixed.landingSearch, previousLanding,
          (nx, ny) => clearObjectives(nx, ny, radius, null) && grid.blocker(units, nx, ny, i, radius) < 0)
        if (choice) {
          landings.set(i, choice)
          landing = choice.point
        } else landings.delete(i)
      }
      const destination = goal ?? landing
      if (!destination) {
        idle(i, x, y, spec)
        return
      }
      if (idlePosts.size) idlePosts.delete(troopIds[index])
      let tx = destination.x - x, ty = destination.y - y
      if (wall) {
        const aim = barriers!.aim(target - wallBase, x, y)
        tx = aim.x - x
        ty = aim.y - y
      }
      const goalDistance = Math.sqrt(tx * tx + ty * ty)
      let distance = goalDistance
      const perimeter = perimeters[target]
      const contact = goal ? sizeOf(target) + radius : 0
      const gap = distance - contact
      const backing = (!inFlight || attacksInAir) && retreating(attack, gap, movement[index] === retreat)
      const range = attack.trigger
      if (kind === role.harpy && inFlight && (conditions.timers.soaring.get(handles[index]) ?? 0) > tick) {
        if (gap <= range) return
        speedFactor *= 2
      }
      const legacyMelee = !mixed && spec.id === legacyBrush?.infantry && attack.shape === 'single'
      const slot = !backing && previousSwing === -1 && units[i + 3] >= 0 && formations?.steer(index, target, x, y, gap, tick)
      if (!slot && goal && (!inFlight || attacksInAir) && !backing && gap <= range && (wall || kind === role.lord || kind === role.catapult || (attacksInAir && inFlight) || (attack.shape === 'arrow' && targetAirborne(target)) || visible(goal, x, y))) {
        movement[index] = 0
        marchFacing[index] = NaN
        const direction = Math.atan2(ty, tx)
        const turn = kind === role.lord ? defenses!.turnLord(units[i + 2], direction) : direction
        units[i + 2] = turn
        if (kind === role.lord && units[i + 3] >= 0) units[i + 3] = -tick
        if (turn !== direction) return
        if (mixed || (attack.shape === 'heal' && units[i + 4] < 0 && !wounded(target))) {
          if (units[i + 3] >= 0) units[i + 3] = -tick
          return
        }
        const opening = units[i + 4] < 0
        let start = spec.post === 'infantry' || spec.post === 'archer' ? index % 6 : 0
        if (opening) {
          if (attack.shape !== 'heal') engage()
          // A retarget can clear the attack frame while the troop is still planted.
          const quick = quickWindup(kind, previousSwing === -1 && units[i + 3] >= 0)
          if (quick || (target >= buildings.length && target < wallBase
            && targetBonus(kind, gap, settlementSpecs[target - buildings.length], enemyHp(target)))) cue('rush', x, y)
          start = Math.min(Math.max(0, actionFrame(attack) - 1), start + quick)
        }
        const swing = opening ? start : (units[i + 4] + 1) % attack.ticks
        if (units[i + 3] < 0 && kind !== role.lord) units[i + 3] = 0
        units[i + 4] = swing
        if (swing === actionFrame(attack) || (kind === role.archer && swing === actionFrame(attack) + 6
          && trained('humans.archer.firingRate'))) {
          const elevation = unitElevation(travel, inFlight)
          playerRelease(i, kind, attack, target, wall ? { x: x + tx, y: y + ty } : goal, elevation)
        }
        return
      }
      units[i + 4] = -1
      if (spec.art === 'legendary') {
        marchColossus(i, spec, destination, body.speed * speedFactor)
        return
      }
      if (attack.shape === 'arrow') movement[index] = backing ? retreat : 0
      const distant = infantry && gap > 48 && (wall || target < buildings.length)
      // Back off only after repeated stalls. Never delay a pending archer exchange.
      if (!flying && !mixed && attack.shape === 'single' && target === previousTarget
        && previousSwing === -1 && units[i + 3] < 0
        && (!check || (distant && !movement[index] && tick + units[i + 3] >= 8 && !slowCheck))) return
      const band: ActionRange = { min: contact + (attack.shape === 'arrow' ? attack.minRange : 0), max: contact + range }
      if (inFlight && goal && !attacksInAir) {
        const choice = nav.flightLanding(x, y, goal, band, radius, tick, previousLanding,
          (nx, ny) => clearObjectives(nx, ny, radius, null) && grid.blocker(units, nx, ny, i, radius) < 0, mixed?.landingSearch)
        if (choice) {
          landings.set(i, choice)
          landing = choice.point
        } else landings.delete(i)
      }
      let aim = goal ? landing : destination
      if (goal && !flying && (!backing || mixed)) {
        if (slot) {
          aim = slot
          speedFactor *= slot.speed
        } else if (distant && units[i + 3] >= 0) {
          // A stopped soldier needs an individual way out of the queue.
          aim = routes!.march(x, y, goal, radius, band, attack, wall ? target - wallBase : undefined)
          if (!aim) return
        } else if (wall) {
          aim = routes!.siege!.wallApproach(target - wallBase, x, y, radius, attack)
          if (!aim) return
        } else if (mixed) {
          const actionRange = pursuitRange(attack, contact, range, distance, backing)
          aim = mixedApproach(x, y, goal, radius, { range: actionRange })
          if (!aim) return
        } else {
          aim = (routes ?? nav).approach(x, y, goal, radius, legacyMelee ? undefined : band)
          if (aim === goal) aim = undefined
        }
        if (!backing && (!aim || wall)) aim = formations?.spread(index, aim ?? goal) ?? aim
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
          if (kind === role.harpy) conditions.timers.dives.set(track(i), tick + 30)
          airborne.delete(i)
          landings.delete(i)
          if (mixed) {
            mixed.takeoff = undefined
            mixed.landingSearch = landingSearch()
          }
        }
        return
      }
      let turn = backing || wall || attack.shape === 'heal' || flying || (aim && aim !== goal)
        ? 0 : perimeter.direction(tx, ty, distance)
      if (turn && gap > range) {
        // The shared infantry perimeter can include the approaching unit itself.
        const toReach = (gap - range) / distance
        if (grid.blocker(units, x + tx * toReach, y + ty * toReach, i, radius) < 0) turn = 0
      }
      const routedRetreat = backing && mixed && !flying
      if (kind === role.knight && trained('humans.fast.chargeDamage')
        && specialists?.charging(handles[index], x, y, tx / distance, ty / distance, 0)) speedFactor *= 2
      if (kind === role.harpy && goal && gap > range && gap < 80 && trained('demons.flier.firstHit')) speedFactor = 2
      let speed: number
      if (backing && attack.shape === 'arrow') {
        const step = attack.retreatSpeed * (inFlight ? 1 : nav.pace(x, y)) * speedFactor
        speed = routedRetreat ? Math.min(distance, step) : -step
      } else {
        speed = Math.min(aim && aim !== goal ? distance : Infinity, body.speed * (flying ? 1 : nav.pace(x, y)) * speedFactor)
      }
      if (attacksInAir && goal && attack.shape === 'arrow') speed = boundFlightBowStep(attack, gap, range, speed)
      if (kind === role.imp && summonedAt.size && summonedAt.has(troopIds[index]) && trained('demons.worker.speed')) {
        speed = Math.min(7.5, aim && aim !== goal ? distance : Math.max(speed, gap))
      }
      const dx = (turn ? ty * turn : tx) * speed / distance
      const dy = (turn ? -tx * turn : ty) * speed / distance
      if (backing) {
        marchFacing[index] = NaN
        units[i + 2] = Math.atan2(goal!.y - y, goal!.x - x)
      }
      const checkPass = check && !flying && (attack.shape === 'single'
        || (attack.shape === 'arrow' && gap > range && gap < range + 2 * radius + speed))
      const side = turn || (index % 2 ? 1 : -1)
      let lastBlocker = -1, contactSquared = 0, blockedAhead = false
      for (const [cos, sin] of coincidentRetreat ? coincidentRetreatTurns : turns) {
        let nx = Math.fround(x + dx * cos - dy * sin * side)
        let ny = Math.fround(y + dy * cos + dx * sin * side)
        if (backing && attack.shape === 'arrow') {
          const right = level.width / 2 - radius, bottom = level.height / 2 - radius
          nx = retreatAxis(x, nx, -right, right)
          ny = retreatAxis(y, ny, -bottom, bottom)
          if (!flying && crossesBarrier(x, y, nx, ny, radius)) {
            if (crossesBarrier(x, y, nx, y, radius)) nx = x
            else ny = y
          }
          const towardX = routedRetreat ? goal!.x - x : tx, towardY = routedRetreat ? goal!.y - y : ty
          if (!coincidentRetreat && (nx - x) * towardX + (ny - y) * towardY > 0) continue
          if (Math.abs(nx - x) + Math.abs(ny - y) < Math.min(attack.retreatSpeed, Math.abs(speed)) / 2) continue
        }
        const above = flying && ((attacksInAir && !!goal) || (kind === role.harpy && !!goal && gap > range)
          || !ground(nx, ny, radius) || (inFlight
          && ((!!landing && !(cos === 1 && speed === distance)) || !canLand(nx, ny, radius, i))))
        if (lastBlocker >= 0 && (nx - units[lastBlocker]) ** 2 + (ny - units[lastBlocker + 1]) ** 2 < contactSquared) continue
        const blocker = grid.blocker(units, nx, ny, i, radius, above ? 'air' : undefined)
        if (blocker >= 0) {
          if (kind === role.hellhound && cos === 1 && trained('demons.fast.leap') && leap(i, target, gap, radius)) break
          if (checkPass && cos === 1) {
            const passed = attack.shape === 'single'
              ? tryPass(i, blocker, dx, dy, speed)
              : !slot && attack.shape === 'arrow' && joinRank(i, blocker, target, range, attack)
            if (passed) break
          }
          // A flier can switch occupancy layers between candidate steps.
          if (!flying) {
            if (!sin) blockedAhead = true
            lastBlocker = blocker
            contactSquared = (radius + targetSpec(blocker).body.radius) ** 2
          }
          continue
        }
        if (checkPass && cos === 1) movement[index] = 0
        if (flying) {
          if (!flightStep(nx, ny, radius) || !clearObjectives(nx, ny, radius, null, above ? 'air' : undefined)) continue
          if (!above) {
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
          // The swept barrier test already covers the destination footprint.
          if (crossesBarrier(x, y, nx, ny, radius)) continue
          if (obstruction(level, nx, ny, radius) || !clearObjectives(nx, ny, radius, null)) continue
        }
        if (kind === role.knight) specialists?.gallop(track(i), x, y)
        if (kind === role.harpy && inFlight && !above) conditions.timers.dives.set(track(i), tick + 30)
        grid.move(units, i, nx, ny)
        if (coincidentRetreat) units[i + 2] = Math.atan2(y - ny, x - nx)
        else if (!backing) {
          turnTicks[index] = pendingTurn
          marchFacing[index] = marchAngle(marchFacing[index], dx, dy, turnTicks, index)
          units[i + 2] = Math.atan2(ny - y, nx - x)
        }
        const travel = backing ? -Math.hypot(nx - x, ny - y) : speed
        units[i + 3] = advanceRun(units[i + 3], travel, spec.runPhasePerUnit)
        break
      }
      if (mixed && landing && airborne.has(i) && blockedLanding(mixed.landingSearch, previousLanding?.point, landing,
        Math.hypot(landing.x - units[i], landing.y - units[i + 1]), tick)) landings.delete(i)
      if (units[i + 4] === -1 && units[i] === x && units[i + 1] === y) {
        if (units[i + 3] >= 0) units[i + 3] = -tick
        else if (blockedAhead && !backing && tick + units[i + 3] >= jamTicks && (index + tick) % 36 === 0) {
          const exit = squeeze(x, y, dx, dy, radius, goalDistance, tick + units[i + 3],
            (nx, ny) => troopPassage(x, y, { x: nx, y: ny }, radius),
            (nx, ny) => grid.blocker(units, nx, ny, i, radius), j => exchange(i, j, destination))
          if (exit) crossRanks(i, exit.x, exit.y, exit.x - x, exit.y - y, Math.hypot(exit.x - x, exit.y - y))
        }
      }
    }
  }

  function deploy(): void {
    if (alarm?.wartime) guardState!.deploy(tick, units, neighbors)
  }

  function advanceCivilians(): void {
    if (!cleared) civilians?.advance(tick, alarm!.wartime, repairs)
  }

  function advance(): void {
    advanceMilitary()
    if (summons && summons.wizardLife?.revivedAt === summons.tick) phoenix()
    deploy()
    advanceCivilians()
  }

  function inspect(id: number): InspectedTroop | undefined {
    const slot = troopIds.indexOf(id)
    if (slot < 0 || slot >= count) return
    const i = slot * stride
    return { tool: specAt(i).id, onHomeland: native(combatRole(specAt(i)), units[i], units[i + 1]), hp: health[slot], airborne: airborne.has(i) }
  }

  function condition() {
    if (cleared || !hp.length || !barriers || (!hits && !barriers.sections.length)) return
    const walls = barriers.snapshot()
    if (hits || walls.wallRevision) return { sessionId, hp: hp.slice(), ...walls }
  }

  function snapshot(buffer: ArrayBuffer | undefined): GameSnapshot {
    const sounds = impacts
    impacts = undefined
    const byteLength = units.byteLength + troopIds.byteLength + troopIds.length
    const storage = buffer?.byteLength === byteLength ? buffer : new ArrayBuffer(byteLength)
    const data = new Float32Array(storage, 0, units.length)
    const identities = new Int32Array(storage, units.byteLength, troopIds.length)
    const rests = idlePosts.size ? new Uint8Array(storage, units.byteLength + troopIds.byteLength, count) : undefined
    data.set(units)
    if (!cleared) formations?.march(data, tick)
    for (let k = 0; k < count; k++) {
      const i = k * stride
      if (rests) {
        const post = idlePosts.get(troopIds[k])
        rests[k] = post?.activity ? restPose(post.activity, tick) : 0
      }
      if (data[i + 4] === -1 && !Number.isNaN(marchFacing[k])) data[i + 2] = marchFacing[k]
    }
    identities.set(troopIds)
    const wounded = []
    for (const [offset, until] of hurtUntil) {
      if (tick >= until) hurtUntil.delete(offset)
      else wounded.push({ offset, fraction: health[offset / stride] / specAt(offset).body.maxHp })
    }
    let recentHits: Set<number> | undefined
    for (const [target, until] of structureHitUntil) {
      if (tick >= until || !enemyHp(target)) structureHitUntil.delete(target)
      else (recentHits ??= new Set()).add(target < wallBase ? target : hp.length + (target - wallBase))
    }
    let playerPowerIndices: Partial<Record<number, number>> | undefined
    for (const [i, cycle] of mixedPowers) {
      if (cycle.index && units[i + 4] >= 0) (playerPowerIndices ??= {})[i] = cycle.index
    }
    return {
      ...specialists?.snapshot(),
      ...(wounded.length && { wounded }),
      ...(recentHits && { recentHits }),
      ...(summonedAt.size && { summonedAt: new Map(summonedAt) }),
      ...(playerPowerIndices && { playerPowerIndices }),
      ...(powerImpacts?.length && { powerImpacts: powerImpacts.slice() }),
      ...(sounds && { impacts: sounds }),
      ...(magic?.active && { magic: magic.snapshot() }),
      deployed: { ...deployed }, castAt: { ...castAt }, spawnReadyAt: { ...spawnReadyAt },
      deathCooldowns: defenses?.deathCooldowns(cooldowns, summons?.tick ?? tick),
      civilians: cleared ? undefined : civilians?.snapshot(),
      wartime: alarm?.wartime ?? false, warChangedAt: alarm?.changedAt,
      erasedByBrush, awaitingRaid, sessionId, rests, hp: hp.slice(), ...(barriers?.snapshot() ?? { wallHp: [] }), data: data.subarray(0, count * stride), troopIds: identities.subarray(0, count), count, hits, tick,
      burning: tactics?.burning(tick) ?? [], repairBudget: repairBudget.slice(), repairs, heals, training: guardState?.training(tick) ?? [],
      bolts: cleared ? [] : archery?.bolts.slice() ?? [], shells: cleared ? [] : battery?.shells.slice() ?? [], arrows: cleared ? [] : powers.snapshot(),
      colossi: cleared ? undefined : colossi?.snapshot(),
      unitSpecs: level.unitSpecs, airborne: [...airborne], unitHeals: unitHeals.slice(),
      siteEffects: tactics?.snapshot(),
      damage: damageEvents.slice(), deflections: deflections.slice(), effects: effects.slice(), erasures: erasures.slice(), guards: guardState?.snapshot(tick, native) ?? [],
      deaths: deaths.slice(0, deathLength), deathUnits: deathUnits.slice(0, deathLength / deathStride),
      deathPoses: deathPoses.slice(0, deathLength / deathStride * deathPoseStride), casualties, rosterRevision,
    }
  }

  function select(kind: UnitSlot): void {
    if (level.unitSpecs.player[kind] && (!level.roster || level.roster.includes(kind))) selected = kind
  }

  function liveBattle() {
    return { level, home, count, units, magic, colossi, formations, troopIds, health, handles, shields, targets, movement, marchFacing, turnTicks,
      airborne, landings, mixedPowers, idlePosts, hurtUntil, summonedAt, hp, repairBudget, healingBudget,
      timers: conditions.timers, flights: powers.flights, local: summons ? undefined : cooldowns,
      barriers, guards: guardState, alarm, civilians, tactics, archery, battery }
  }

  function save(module?: typeof Defenses): SavedHorde {
    return (module ?? defenses)!.saveBattle(liveBattle(), {
      tick, hits, casualties, rosterRevision, nextHandle, awaitingRaid, rallyUntil, cleared,
    })
  }

  function restore(saved: SavedHorde) {
    if (!defenses) throw new Error('Prepare defenses before resuming a saved battle.')
    if (saved.magic) magic ??= spellbook(defenses)
    if (awaitingRaid && saved.guards) prepareRaid(defenses)
    reserve(saved.health.length)
    if (saved.colossi) awaken()
    defenses.resumeBattle(liveBattle(), saved)
    ;({ tick, hits, casualties, rosterRevision, nextHandle, awaitingRaid, rallyUntil, cleared } = saved)
    count = saved.health.length
    for (let k = 0; k < count; k++) {
      const i = k * stride
      const spec = specAt(i)
      deployed[spec.id] = (deployed[spec.id] ?? 0) + 1
      registerBody(spec.body.radius)
      if (combatRole(spec) === role.shieldbearer) {
        playerShields++
        shields[k] ||= trained('humans.infantry.lastStand')
      }
      grid.insert(units, i, units[i], units[i + 1])
      if (handles[k]) tracked.set(handles[k], i)
    }
    if (saved.dismissed) for (let k = count - 1; k >= 0; k--) if (!health[k]) remove(k * stride)
  }

  return { save, restore, get saveRevision() { return [tick, rosterRevision, count, cleared, awaitingRaid, level.starter, magic?.revision].join(':') },
    military, get hunt() { return guardState?.hunt }, advanceMilitary, phoenix, deploy, advanceCivilians, connectNeighbors, strikeAllies, strikeDefenders, get barriers() { return barriers },
    get magic() { return magic },
    get loadout() { return { spells: level.spells, abilities: level.abilities, upgrades: level.upgrades } },
    canSummon, spawn, erase, recallAll, raid, select, cast, advance, inspect, condition, snapshot, setSounds, equip, expand, settle, arrive, regroup, targetGap, targetBounds, dismissDistant,
    brushWidth: () => selected === undefined ? undefined : brushSpread(level.abilities, level.unitSpecs.player[selected]!.body.radius),
    get count() { return count },
    observeAttempts: friendly ? undefined : alarm?.observeAttempts,
    get town() { return level.town },
    get wartime() { return alarm?.wartime ?? false },
    get warChangedAt() { return alarm?.changedAt },
    get touched() { return magic?.active || guardState?.hunt?.active || alarm?.wartime || count > 0 || casualties > 0 || hits > 0 || (!awaitingRaid && isClearing(level)) },
    clearErasures() { erasures.length = 0 },
    get cleared() { return cleared },
  }
}
