import type { Magic } from './spell-effects.ts'
import type { UnitSlot } from '../content/units.ts'
import type { Point } from '../world.ts'
import { stride } from '../world-core.ts'
import { magicRange } from '../wizard.ts'
import type { Presence } from '../town-presence.ts'
import type { Summons } from './battle-horde.ts'
import type { BattleInput } from './battle-input.ts'
import type * as Defenses from './defenses.ts'
import type { Activity, Walk } from './idle.ts'
import type { Landing } from './navigation.ts'
import { saveCycles, wallBase, type PowerCycle, type Shot } from './powers.ts'
import type { createConditions } from './tactics.ts'

type LiveBattle = {
  formations?: ReturnType<typeof Defenses.createFormations>
  colossi?: ReturnType<typeof Defenses.createColossi>
  level: BattleInput, home: Point, count: number
  units: Float32Array, troopIds: Int32Array, health: Float32Array, handles: Int32Array, shields: Uint8Array
  targets: Int32Array, movement: Int8Array, marchFacing: Float32Array, turnTicks: Int8Array
  airborne: Set<number>, landings: Map<number, Landing>, mixedPowers: Map<number, PowerCycle>
  idlePosts: Map<number, Point & { first: number, activity?: Activity }>, hurtUntil: Map<number, number>
  summonedAt: Map<number, number>
  hp: number[], repairBudget: number[], healingBudget: number[]
  timers: ReturnType<typeof createConditions>['timers']
  flights: Map<number, Shot[]>, local?: Pick<Summons, 'castAt' | 'ready' | 'demolition'>
  barriers?: ReturnType<typeof Defenses.createBarriers>
  guards?: ReturnType<typeof Defenses.createGuards>
  alarm?: ReturnType<typeof Defenses.createAlarm>
  civilians?: ReturnType<typeof Defenses.createCivilians>
  tactics?: ReturnType<typeof Defenses.createSiteTactics>
  magic?: Magic
  archery?: ReturnType<typeof Defenses.createArchery>
  battery?: ReturnType<typeof Defenses.createBattery>
}

type Counters = {
  tick: number, hits: number, casualties: number, rosterRevision: number, nextHandle: number
  awaitingRaid: boolean, rallyUntil: number, cleared: boolean
}

// Most soldiers can be idle at once. Pack the common timers and keep only walking destinations sparse.
function savePosts(posts: LiveBattle['idlePosts']) {
  const positions = new Float32Array(posts.size * 2)
  const times = new Int32Array(posts.size * 6)
  const poses = new Uint8Array(posts.size * 2)
  const walks = new Map<number, Walk>()
  let k = 0
  for (const [id, { x, y, first, activity }] of posts) {
    positions[k * 2] = x
    positions[k * 2 + 1] = y
    times[k * 6] = id
    times[k * 6 + 1] = first
    if (activity) {
      poses[k * 2] = activity.choice + 1
      poses[k * 2 + 1] = activity.pose
      times.set([activity.start, activity.until, activity.sitFrom, activity.sitUntil], k * 6 + 2)
      if (activity.walk) walks.set(id, activity.walk)
    }
    k++
  }
  return { positions, times, poses, walks }
}

function restorePosts(posts: LiveBattle['idlePosts'], { positions, times, poses, walks }: ReturnType<typeof savePosts>) {
  for (let i = 0; i < positions.length; i += 2) {
    const j = i * 3, id = times[j], pose = poses[i + 1]
    if (pose !== 0 && pose !== 1 && pose !== 2) throw new RangeError('Invalid saved rest pose.')
    const activity: Activity | undefined = poses[i] ? { choice: poses[i] - 1, pose, start: times[j + 2], until: times[j + 3],
      sitFrom: times[j + 4], sitUntil: times[j + 5], walk: walks.get(id) } : undefined
    posts.set(id, { x: positions[i], y: positions[i + 1], first: times[j + 1], activity })
  }
}

export function saveBattle(state: LiveBattle, counters: Counters) {
  const { count, level, home, timers, local } = state
  return {
    colossi: state.colossi?.save(),
    formations: !counters.cleared ? state.formations?.save(count, counters.tick) : undefined,
    ...counters, ...(level.town && { town: level.town }), seed: level.seed, version: level.version, width: level.width,
    home: { x: home.x, y: home.y }, dismissed: 0,
    maxHp: Object.fromEntries(Object.values(level.unitSpecs.player).flatMap(spec => spec ? [[spec.id, spec.body.maxHp]] : [])),
    units: state.units.slice(0, count * stride), troopIds: state.troopIds.slice(0, count), health: state.health.slice(0, count),
    handles: state.handles.slice(0, count), shields: state.shields.slice(0, count), targets: state.targets.slice(0, count),
    movement: state.movement.slice(0, count), marchFacing: state.marchFacing.slice(0, count), turnTicks: state.turnTicks.slice(0, count),
    airborne: [...state.airborne], landings: new Map(state.landings), mixedPowers: saveCycles(state.mixedPowers),
    idlePosts: savePosts(state.idlePosts), hurtUntil: new Map(state.hurtUntil),
    ...(state.summonedAt.size && { summonedAt: new Map(state.summonedAt) }),
    hp: state.hp.slice(), repairBudget: state.repairBudget.slice(), healingBudget: state.healingBudget.slice(),
    timers: structuredClone(timers), flights: structuredClone(state.flights), local: local && structuredClone(local),
    magic: state.magic?.save(),
    ...(state.barriers?.sections.length && { wallBase }),
    barriers: state.barriers?.save(), guards: state.guards?.save(counters.tick), alarm: state.alarm?.save(),
    civilians: state.civilians?.save(), tactics: state.tactics?.save(), archery: state.archery?.save(), battery: state.battery?.save(),
  }
}

export type SavedHorde = ReturnType<typeof saveBattle> & { ringsApplied?: number }

export function savedCount(saved: SavedHorde): number {
  return saved.health.length - saved.dismissed
}

// Sleeping troops don't move. Once all survivors have a town, wizard steps can skip the whole group.
const sheltered = new WeakMap<Presence, WeakSet<SavedHorde>>()

// Tombstone sleeping troops until the grid is rebuilt. This keeps targeting handles stable across repeated dismissals.
export function dismissSaved(saved: SavedHorde, wizard?: Point, deployed?: Summons['deployed'], abilities?: BattleInput['abilities'], presence?: Presence): number {
  if (!savedCount(saved)) return 0
  if (wizard && presence && sheltered.get(presence)?.has(saved)) return 0
  let needsWizard = false
  const reach = magicRange(abilities) ** 2
  const before = saved.dismissed
  for (let k = 0; k < saved.health.length; k++) {
    if (!saved.health[k]) continue
    const i = k * stride
    if (wizard) {
      const x = saved.home.x + saved.units[i], y = saved.home.y + saved.units[i + 1]
      if (presence?.covers(x, y)) continue
      if ((x - wizard.x) ** 2 + (y - wizard.y) ** 2 <= reach) {
        needsWizard = true
        continue
      }
    }
    if (deployed) deployed[saved.units[i + 5] as UnitSlot]!--
    saved.health[k] = 0
    saved.dismissed++
  }
  if (wizard && presence && !needsWizard) {
    let groups = sheltered.get(presence)
    if (!groups) sheltered.set(presence, groups = new WeakSet())
    groups.add(saved)
  }
  return saved.dismissed - before
}

function copyMap<T>(dest: Map<number, T>, saved: Map<number, T>) {
  for (const [k, value] of saved) dest.set(k, value)
}

export function resumeBattle(state: LiveBattle, saved: SavedHorde) {
  const { level, hp, home } = state
  const count = saved.health.length
  if (saved.guards) state.guards!.prepareSlots(saved.guards)
  if (state.count || saved.seed !== level.seed || saved.version !== level.version
    || saved.town?.id !== level.town?.id || saved.town?.race !== level.town?.race || saved.town?.level !== level.town?.level
    || saved.home.x !== home.x || saved.home.y !== home.y || !Number.isSafeInteger(saved.tick) || saved.tick < 0
    || saved.hp.length !== hp.length || saved.healingBudget.length !== state.healingBudget.length
    || saved.repairBudget.length !== hp.length || saved.units.length !== count * stride
    || saved.awaitingRaid && !state.level.guards.length) throw new RangeError('Saved battle does not match the battlefield.')
  state.units.set(saved.units)
  for (const key of ['troopIds', 'health', 'handles', 'shields', 'targets', 'movement', 'marchFacing', 'turnTicks'] as const) {
    if (saved[key].length !== count) throw new RangeError('Invalid saved army length.')
    state[key].set(saved[key])
  }
  for (let k = 0; k < count; k++) {
    const i = k * stride
    const slot = saved.units[i + 5] as UnitSlot
    const spec = level.unitSpecs.player[slot]
    const powers = saved.mixedPowers.get(i)
    if (!spec || !(saved.health[k] >= 0 && saved.health[k] <= saved.maxHp[slot])
      || !Number.isFinite(saved.units[i]) || !Number.isFinite(saved.units[i + 1])
      || (spec.powers.length > 1 && (!powers || powers.readyAt.length !== spec.powers.length || !spec.powers[powers.index]))) {
      throw new RangeError('Invalid saved soldier or unavailable unit.')
    }
    if (spec.body.maxHp !== saved.maxHp[slot]) {
      state.health[k] = Math.ceil(saved.health[k] * spec.body.maxHp / saved.maxHp[slot])
    }
  }
  for (let i = 0; i < hp.length; i++) {
    if (!(saved.hp[i] >= 0 && saved.hp[i] <= hp[i])) throw new RangeError('Invalid saved building health.')
    hp[i] = saved.hp[i]
    state.repairBudget[i] = saved.repairBudget[i]
  }
  for (const [i, budget] of saved.healingBudget.entries()) {
    const previous = saved.guards?.maxHp?.[i]
    const current = state.healingBudget[i]
    state.healingBudget[i] = previous && previous !== current ? Math.ceil(budget * current / previous) : budget
  }
  for (const i of saved.airborne) state.airborne.add(i)
  copyMap(state.landings, saved.landings)
  copyMap(state.mixedPowers, saved.mixedPowers)
  restorePosts(state.idlePosts, saved.idlePosts)
  copyMap(state.hurtUntil, saved.hurtUntil)
  if (saved.summonedAt) copyMap(state.summonedAt, saved.summonedAt)
  // Older saves carry the attack as it was at release, before weapons had penetration.
  for (const [tick, shots] of saved.flights) {
    state.flights.set(tick, shots.map(shot => {
      const { attack } = shot
      if (attack.penetration === undefined) {
        return { ...shot, attack: { ...attack, penetration: attack.profile === 'siege' ? 7 : 0 } }
      }
      if (!Number.isSafeInteger(attack.penetration) || attack.penetration < 0) throw new RangeError('Invalid saved penetration.')
      return shot
    }))
  }
  for (const key of ['stopped', 'marked', 'poisoned', 'lifted', 'dives'] as const) copyMap(state.timers[key], saved.timers[key])
  if (saved.timers.remainders) {
    for (const [target, remainder] of saved.timers.remainders) {
      if (!Number.isSafeInteger(target) || !Number.isInteger(remainder) || remainder < -50 || remainder >= 50) {
        throw new RangeError('Invalid saved terrain damage.')
      }
      state.timers.remainders.set(target, remainder)
    }
  }
  copyMap(state.timers.meals, saved.timers.meals)
  if (saved.timers.soaring) copyMap(state.timers.soaring, saved.timers.soaring)
  copyMap(state.timers.runs, saved.timers.runs)
  if (state.local && saved.local) {
    Object.assign(state.local.castAt, saved.local.castAt)
    Object.assign(state.local.ready, saved.local.ready)
    if (saved.local.demolition) state.local.demolition = structuredClone(saved.local.demolition)
  }
  if (saved.magic) state.magic!.restore(saved.magic)
  if (saved.barriers) state.barriers!.restore(saved.barriers)
  if (saved.guards) state.guards!.restore(saved.guards, saved.tick)
  if (saved.alarm) state.alarm!.restore(saved.alarm)
  if (saved.civilians) state.civilians!.restore(saved.civilians)
  if (saved.tactics) state.tactics!.restore(saved.tactics)
  if (saved.archery) state.archery!.restore(saved.archery)
  if (saved.battery) state.battery!.restore(saved.battery)
  if (saved.colossi) state.colossi!.restore(saved.colossi)
  let formations = saved.formations
  if (saved.barriers?.count && saved.wallBase === undefined) {
    // Legacy wall targets followed the last guard slot, including unused reserves.
    const first = hp.length + saved.healingBudget.length
    const end = first + saved.barriers.count
    const migrate = (id: number) => id >= first && id < end ? wallBase + id - first : id
    for (let k = 0; k < count; k++) state.targets[k] = migrate(state.targets[k])
    for (const [i, cycle] of saved.mixedPowers) {
      state.mixedPowers.set(i, { ...cycle, actions: cycle.actions.map(migrate), pursuits: cycle.pursuits.map(migrate) })
    }
    for (const [tick, shots] of state.flights) {
      state.flights.set(tick, shots.map(shot => ({ ...shot, target: migrate(shot.target) })))
    }
    if (formations) formations = { ...formations, groups: formations.groups.map(g => ({ ...g, target: migrate(g.target) })) }
  }
  if (formations) state.formations?.restore(formations, count, saved.tick)
}
