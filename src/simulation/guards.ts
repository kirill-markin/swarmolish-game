import { advanceRun, crossingTicks, keepOverhang, passOffset, passTicks, projection, radius, productionDoor, rest, stride } from '../world-core.ts'
import { citySectionAt, citySections, insideCity } from '../city-wall.ts'
import { fortGeometry, outworks } from '../fort.ts'
import { mix } from '../generation/campaign-base.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import { squareKind } from '../generation/settlement-squares.ts'
import { createRanks, usesRanks } from './formations.ts'
import { guardianHunt, focusTicks, type Hunt } from './guardian-hunt.ts'
import { marchAngle } from './march.ts'
import { lordAdvance, turnLord } from './colossi.ts'
import type { GuardHome, GuardSnapshot, Point, View } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { District } from './civilians.ts'
import { createGrid } from './grid.ts'
import { clearCrossing, headOn, jamTicks, squeeze } from './congestion.ts'
import { raidEntrance } from './raid.ts'
import { isClearing } from './worker-protocol.ts'
import { actionFrame, boundFlightBowStep, choosePower, noTarget, powerCycle, pursuitRange, reachesAir, recordRelease, retreating, saveCycles, searchPowers, strikesInFlight, windingUp, type PowerCycle } from './powers.ts'
import { blockedLanding, coincidentRetreatTurns, landingSearch, retreatAxis, turns, type ActionRange, type ActionRoute, type Landing, type Post, type navigation } from './navigation.ts'
import type { Power } from '../content/units.ts'
import { idleRadius, idleStep, nextActivity, postWalk, restPose, type Activity, type Walk } from './idle.ts'
import { canAttack } from '../content/battle-rules.ts'
import { allyNotice, combatRole, front, quickWindup, role, screens, type createConditions } from './tactics.ts'
import { rank } from '../content/training.ts'
import { foreignPost, invadingGuards, opponent, skirmishTarget, type Opponent } from './skirmish.ts'

export { reserveTicks } from '../content/battle-rules.ts'

type PostBounds = Post & Readonly<{ home: Point, leash: number, right: number, top: number, bottom: number }>

function withinPost(post: PostBounds, from: Point, x: number, y: number): boolean {
  const { home, leash, right, top, bottom } = post
  if (Math.abs(x) > right || y < top || y > bottom) return false
  const stray = (x - home.x) ** 2 + (y - home.y) ** 2
  return stray <= leash ** 2 || stray < (from.x - home.x) ** 2 + (from.y - home.y) ** 2
}

function postKey(this: PostBounds) {
  const bounds = `/${this.right}/${this.top}/${this.bottom}`
  return this.leash === Infinity ? bounds : `${bounds}/${this.home.x}/${this.home.y}/${this.leash}`
}

function contains(this: PostBounds, point: Point) {
  return withinPost(this, this.home, point.x, point.y)
}

function allows(this: PostBounds, from: Point, to: Point) {
  if (!withinPost(this, from, to.x, to.y)) return false
  const { home, leash } = this
  return (to.x - home.x) ** 2 + (to.y - home.y) ** 2 <= leash ** 2
    || (to.x - home.x) * (to.x - from.x) + (to.y - home.y) * (to.y - from.y) <= 0
}

const postAngles = [0, ...Array.from({ length: 12 }, (_, i) => (i + 1) * Math.PI / 24).flatMap(a => [a, -a])]

type ClearOfEnemies = (x: number, y: number, size: number, self: GuardSnapshot | null) => boolean

type GuardState = { -readonly [Key in keyof GuardSnapshot]: GuardSnapshot[Key] } & {
  lastStandUsed?: boolean
  guardianHunt?: Hunt
}

const raidTarget = foreignPost - 1
const outward = { ne: -Math.PI / 4, se: Math.PI / 4, sw: 3 * Math.PI / 4, nw: -3 * Math.PI / 4 }

function postFacings({ cityWall, fort, buildings, terrain, guards }: BattleInput) {
  const yards = outworks(cityWall)
  const entrances = cityWall?.bastion ? citySections(cityWall).filter(w => w.gate)
    : cityWall?.gates.map(index => citySectionAt(cityWall, index)) ?? []
  if (!cityWall?.bastion) {
    for (const yard of yards) for (const index of yard.gates) entrances.push(citySectionAt(yard, index))
  }
  const gates = entrances.map(({ x, y, side }) => ({ x, y, facing: outward[side] }))
  if (fort && terrain?.streets) {
    const facing = !fortGeometry(fort).diagonal ? Math.PI / 2
      : fort.gate.x > buildings[fort.keep].x ? outward.se : outward.sw
    gates.push({ ...fort.gate, facing })
  }
  const drillGrounds = terrain?.streets?.filter(s => squareKind(s) === 'parade')
  const drillMedics: number[] = []
  const postFacing = guards.map((home, index) => {
    if (home.reserveFor !== undefined || home.patrol) return
    const square = drillGrounds?.find(s => distanceToSegmentSquared(home, s.a, s.b) <= s.radius ** 2)
    if (square) {
      if (home.creature.powers[0].shape === 'heal') drillMedics.push(index)
      const { a, b } = square
      const dx = b.x - a.x, dy = b.y - a.y
      const side = dx * (home.y - a.y) > dy * (home.x - a.x) ? 1 : -1
      return Math.atan2(-side * dx, side * dy)
    }
    let nearest = 84 ** 2
    let facing: number | undefined
    for (const gate of gates) {
      const distance = (gate.x - home.x) ** 2 + (gate.y - home.y) ** 2
      if (distance < nearest) {
        nearest = distance
        facing = gate.facing
      }
    }
    if (facing !== undefined) return facing
    for (const yard of yards) {
      if (insideCity(yard, home.x, home.y, 0)) return Math.atan2(yard.center.y - home.y, yard.center.x - home.x)
    }
  })
  return { postFacing, drillMedics }
}

function idleFacing(seed: number, index: number, tick: number): number {
  return (mix(seed ^ Math.imul(index + 1, 379) ^ tick) / 2 ** 31 - 1) * Math.PI
}

function guardState({ x, y, creature, reserveFor }: GuardHome, spawnedAt: number): GuardState {
  const hp = reserveFor === undefined || spawnedAt > 0 ? creature.body.maxHp : 0
  return { x, y, hp, spawnedAt, facing: Math.PI / 2, runPhase: -1, attackTick: -1, idleTicks: 0,
    ...(combatRole(creature) === role.judge && { airborne: true }) }
}

function guardBuffers(length: number) {
  return {
    locked: new Int32Array(length).fill(noTarget), backing: new Uint8Array(length),
    patrolEnds: new Uint8Array(length), restUntil: new Int32Array(length),
    marchFacing: new Float64Array(length).fill(NaN), turnTicks: new Int8Array(length),
  }
}

export function createGuards(level: BattleInput, hp: readonly number[], grid: ReturnType<typeof createGrid>,
  clearOfEnemies: ClearOfEnemies, releaseTarget: (target: number) => void,
  roster: {
    posts: BattleInput['guards'][number][], settlementSpecs: BattleInput['unitSpecs']['settlement'][number][],
    healingBudget: number[], objectives: Point[], sizes: number[],
  }) {
  const detours = new WeakMap<GuardSnapshot, { goal: Point, step?: Point, until: number }>()
  const { postFacing, drillMedics } = postFacings(level)
  const raidOpening = isClearing(level)
  const guards = level.guards.map((home, index) => {
    const guard = guardState(home, 0)
    if (!raidOpening && guard.hp && !home.patrol && home.creature.art !== 'legendary') {
      guard.facing = postFacing[index] ?? idleFacing(level.seed, index, 0)
    }
    return guard
  })
  const hunt = !level.town && level.guardianTerritory ? guardianHunt(level.guardianTerritory, guards, level) : undefined
  const { settlementSpecs: settlement, healingBudget, objectives, sizes } = roster
  const posts = guards.length
  objectives.push(...guards)
  for (const spec of settlement) sizes.push(spec.body.radius)
  let active = guards.flatMap((g, i) => g.hp ? [i] : [])
  let targets = [...level.sites.keys(), ...active.map(i => level.sites.length + i)]
  const sites = [...level.buildings, ...level.towers]
  const cells = new Map<number, { nearest: number, candidates: number[] }>()

  const shields = settlement.flatMap((spec, i) => combatRole(spec) === role.shieldbearer ? [i] : [])
  let buffers = guardBuffers(posts)
  const opponents = new Map<number, Opponent>()
  const mixedPowers = new Map<number, PowerCycle>()
  const recruitPosts: (Point | undefined)[] = guards.map(() => undefined)
  const activities: (Activity | undefined)[] = guards.map(() => undefined)
  const gate = level.fort?.moat && level.fort.gate
  const sentries = level.guards.map((home, k) =>
    !!gate && Math.hypot(home.x - gate.x, home.y - gate.y) <= settlement[k].behavior.aggro)
  const landings: ({ target: number, choice: Landing } | undefined)[] = guards.map(() => undefined)
  const reserves = new Map<number, { slots: number[], door: Point, duration: number, ready: number, source: number }>()
  for (const [index, { creature, reserveFor }] of level.guards.entries()) {
    if (reserveFor === undefined) {
      if (creature.powers.length > 1) mixedPowers.set(index, powerCycle(creature.powers))
      continue
    }
    const site = reserveFor < level.towers.length ? level.buildings.length + reserveFor : reserveFor - level.towers.length
    const tower = sites[site]
    const spec = level.towerRules[reserveFor]
    const production = spec?.recruitTicks
    if (!tower || production === undefined || reserves.has(reserveFor)) {
      throw new RangeError(`Guard ${index} needs a dedicated production site at tower ${reserveFor}`)
    }
    const size = level.sites[site].radius
    reserves.set(reserveFor, { source: site, slots: [index], duration: production, ready: 0, door: productionDoor(tower, size, creature.body.radius) })
  }
  const exits = [...reserves.values()].map(({ door, slots }) => ({ ...door, radius: settlement[slots[0]].body.radius }))
  function blockedExit(x: number, y: number, size: number) {
    return exits.find(p => (p.x - x) ** 2 + (p.y - y) ** 2 < (p.radius + size) ** 2)
  }
  for (const [index, spec] of level.towerRules.entries()) {
    if (spec.standing && !reserves.has(index)) {
      throw new RangeError(`${spec.name} ${index} lacks a reserve guard`)
    }
  }

  // Unfiltered melee chooses a building by center before checking the walls.
  // From the center to any corner, the gap between two distances can shrink by at most one diagonal.
  function meleeTargets(x: number, y: number, range: number) {
    if (sites.length < 2) return targets
    const side = 64, reach = side * Math.SQRT1_2
    const col = Math.floor(x / side), row = Math.floor(y / side)
    const key = row * 65536 + col
    const cached = cells.get(key)
    if (cached && hp[cached.nearest]) return cached.candidates
    const cx = (col + .5) * side, cy = (row + .5) * side
    const distanceSquared = (i: number) => (sites[i].x - cx) ** 2 + (sites[i].y - cy) ** 2
    let best = Infinity, nearest = -1
    for (let i = 0; i < sites.length; i++) {
      if (!hp[i]) continue
      const squared = distanceSquared(i)
      if (squared < best) {
        best = squared
        nearest = i
      }
    }
    const limit = Math.sqrt(best) + reach
    if (limit > range) return targets
    const cutoff = (limit + reach) ** 2
    const candidates = targets.filter(i => i >= sites.length || distanceSquared(i) <= cutoff)
    cells.set(key, { nearest, candidates })
    return candidates
  }

  function guardBlocker(x: number, y: number, size: number, self: GuardSnapshot | null, layer: 'air' | undefined, leaving?: GuardSnapshot): number {
    // The grid rounds to Float32. Use the original positions for exact contact.
    const nearby = active.length >= 32 ? occupancy ??= indexGuards() : undefined
    const candidates = nearby ? nearby.grid.within(nearby.units, x, y, size + 1, 'body') : active
    for (const offset of candidates) {
      const i = nearby ? offset / 2 : offset
      const guard = guards[i]
      if (guard === self || guard === leaving || !guard.hp || !!guard.airborne !== (layer === 'air') || settlement[i].art === 'legendary') continue
      const contact = size + settlement[i].body.radius
      if ((guard.x - x) ** 2 + (guard.y - y) ** 2 < contact * contact) return i
    }
    return -1
  }

  function clearGuards(x: number, y: number, size: number, self: GuardSnapshot | null, layer: 'air' | undefined): boolean {
    return guardBlocker(x, y, size, self, layer) < 0
  }

  function indexGuards() {
    const units = new Float32Array(2 * buffers.locked.length)
    const largest = settlement.reduce((size, spec) => Math.max(size, spec.body.radius), radius)
    const grid = createGrid({
      radiusAt: i => settlement[i / 2].body.radius, maxRadius: () => largest, standardOnly: () => false,
      airborne: i => guards[i / 2].airborne === true,
      transparent: i => settlement[i / 2].art === 'legendary',
    })
    function insert(i: number) {
      grid.insert(units, 2 * i, Math.fround(guards[i].x), Math.fround(guards[i].y))
    }
    for (const i of active) insert(i)
    return { grid, units, insert, get count() { return active.length } }
  }
  let occupancy: ReturnType<typeof indexGuards> | undefined

  function moveGuard(index: number, x: number, y: number) {
    occupancy?.grid.move(occupancy.units, 2 * index, Math.fround(x), Math.fround(y))
    guards[index].x = x
    guards[index].y = y
  }

  let raid: { view: View, offsets: (number | undefined)[] } | undefined
  let entrance: ReturnType<typeof raidEntrance> | undefined
  // Guards target negative troop handles or foreign posts. The opening road
  // is a shared destination until each raider breaks away to fight.
  const marchTarget = (k: number) => entrance?.course && raid?.offsets[k] !== undefined ? raidTarget : buffers.locked[k]
  const formations = settlement.some(usesRanks) ? createRanks({
    stride: 2, buildingCount: 0,
    within(x, y, reach) {
      const index = occupancy ??= indexGuards()
      return index.grid.within(index.units, x, y, reach)
    },
    spec: k => settlement[k],
    x: k => guards[k].x, y: k => guards[k].y,
    phase: k => guards[k].runPhase, stoppedTicks: k => guards[k].idleTicks, swing: k => guards[k].attackTick,
    retreating: k => !!buffers.backing[k], target: marchTarget,
    validTarget: target => target < noTarget || (target === raidTarget && !!entrance?.course)
      || (target >= foreignPost && target < foreignPost + guards.length),
    sameTarget(a, b) {
      if (a === b) return true
      if (a < foreignPost || b < foreignPost) return false
      const first = opponents.get(a), second = opponents.get(b)
      return !!first && !!second && first.index === second.index && first.spawnedAt === second.spawnedAt
        && first.x === second.x && first.y === second.y
    },
  }) : undefined

  function enterClearing(tick: number, units: Float32Array, view: View, route: ReturnType<typeof navigation>['reachableApproach']) {
    const center = { x: 0, y: 0 }
    raid = { view, offsets: [] }
    entrance = raidEntrance(level, view, raid.offsets)
    for (const g of guards) g.hp = 0
    for (const [k, g] of guards.entries()) {
      const { body } = level.guards[k].creature
      for (let n = 0; n < 60 * 40; n++) {
        const { x, y } = entrance.position(k, n)
        if (!clearOfEnemies(x, y, body.radius, g) || grid.blocker(units, x, y, -1, body.radius) >= 0
          || !route(x, y, center, body.radius, undefined)) continue
        moveGuard(k, x, y)
        Object.assign(g, { hp: body.maxHp, spawnedAt: tick })
        break
      }
      if (!g.hp) throw new RangeError('No free ground for the Peasant raid')
    }
  }

  function mobilize(tick: number) {
    for (const site of reserves.values()) site.ready = tick + site.duration
  }

  function dismiss(retire: (index: number) => void) {
    for (const site of reserves.values()) {
      site.ready = 0
      for (const index of site.slots) {
        const g = guards[index]
        if (g.hp) {
          g.hp = 0
          retire(index)
        }
        Object.assign(g, guardState(level.guards[index], 0))
      }
    }
  }

  function occupiedByNeighbor(neighbors: readonly District[], door: Point, size: number) {
    for (const { military, x, y } of neighbors) {
      const dx = door.x - x, dy = door.y - y
      const { width, height } = military.bounds
      if (Math.abs(dx) > width / 2 + size || Math.abs(dy) > height / 2 + size) continue
      if (military.count && military.grid.within(military.units, dx, dy, size, 'placement').length) return true
      const defenders = military.defenders
      if (defenders && defenders.grid.within(defenders.units, dx, dy, size, 'placement').length) return true
    }
    return false
  }

  function appendRecruit(template: number) {
    const home = level.guards[template]
    if (!Number.isInteger(template) || template >= posts || home?.reserveFor === undefined) {
      throw new RangeError('Invalid recruit template.')
    }
    const index = guards.length
    if (index === buffers.locked.length) {
      const next = guardBuffers(Math.max(8, index * 2))
      for (const key of Object.keys(buffers) as (keyof typeof buffers)[]) next[key].set(buffers[key])
      buffers = next
      occupancy = undefined
    }
    const guard = { ...guardState(home, 0), template }
    guards.push(guard)
    const spec = settlement[template]
    roster.posts.push({ ...home, template })
    settlement.push(spec)
    healingBudget.push(spec.body.maxHp)
    objectives.push(guard)
    sizes.push(spec.body.radius)
    reserves.get(home.reserveFor)!.slots.push(index)
    if (combatRole(settlement[index]) === role.shieldbearer) shields.push(index)
    sentries.push(sentries[template])
    landings.push(undefined)
    recruitPosts.push(undefined)
    activities.push(undefined)
    return index
  }

  function equip(next: BattleInput) {
    for (let k = 0; k < guards.length; k++) {
      const post = roster.posts[k]
      const spec = next.unitSpecs.settlement[post.template ?? k]
      const before = settlement[k].body.maxHp
      if (before !== spec.body.maxHp) {
        guards[k].hp = Math.ceil(guards[k].hp * spec.body.maxHp / before)
        healingBudget[k] = Math.ceil(healingBudget[k] * spec.body.maxHp / before)
      }
      settlement[k] = spec
      roster.posts[k] = { ...post, creature: spec }
    }
    formations?.equip()
  }

  function prepareSlots(saved: ReturnType<typeof save>) {
    if (saved.templates) {
      if (saved.templates.length !== saved.slots.length - posts) throw new RangeError('Invalid recruit count.')
      for (const template of saved.templates) appendRecruit(template)
    } else if (saved.slots.length > posts) {
      // Older battles stored five extra waves in producer order, including empty slots.
      if (saved.slots.length !== posts + 5 * reserves.size) throw new RangeError('Invalid legacy recruit count.')
      for (let wave = 0; wave < 5; wave++) {
        for (const { slots } of reserves.values()) appendRecruit(slots[0])
      }
    }
  }

  function deploy(tick: number, units: Float32Array, neighbors: readonly District[]) {
    for (const site of reserves.values()) {
      if (!site.ready || tick < site.ready || !hp[site.source]) continue
      const { door, slots } = site
      const { body, powers } = settlement[slots[0]]
      if (!clearOfEnemies(door.x, door.y, body.radius, null) || grid.blocker(units, door.x, door.y, -1, body.radius) >= 0
        || occupiedByNeighbor(neighbors, door, body.radius)) continue
      const index = slots.find(i => !guards[i].hp) ?? appendRecruit(slots[0])
      const g = guards[index]
      const home = level.guards[index]
      const target = level.sites.length + index
      if (g.spawnedAt) {
        releaseTarget(target)
        for (const ally of active) if (buffers.locked[ally] === target) buffers.locked[ally] = noTarget
      }
      // The horde holds a reference to this slot in its list of objectives.
      delete g.lastStandUsed
      Object.assign(g, guardState(home, tick), door)
      if (powers.length > 1) mixedPowers.set(index, powerCycle(powers))
      occupancy?.insert(index)
      active.push(index)
      targets.push(target)
      cells.clear()
      site.ready = tick + site.duration
    }
  }

  function fallen(index: number) {
    formations?.remove(index)
    occupancy?.grid.remove(occupancy.units, 2 * index)
    cells.clear()
    // A sweep or blast may still be iterating the previous list.
    active = active.filter(i => i !== index)
    targets = targets.filter(k => k !== level.sites.length + index)
    const g = guards[index]
    g.attackTick = g.runPhase = -1
    delete g.guardianHunt
    delete g.hurtUntil
    delete g.airborne
    delete g.rest
    recruitPosts[index] = undefined
    activities[index] = undefined
    buffers.restUntil[index] = 0
    buffers.marchFacing[index] = NaN
    buffers.locked[index] = noTarget
    opponents.delete(foreignPost + index)
    buffers.backing[index] = buffers.patrolEnds[index] = 0
    landings[index] = undefined
    mixedPowers.delete(index)
  }

  function training(tick: number): number[] {
    const remaining = new Array<number>(posts).fill(0)
    for (const { ready, slots, source } of reserves.values()) {
      if (!ready || !hp[source]) continue
      remaining[slots[0]] = ready > tick ? ready - tick : -1
    }
    return remaining
  }

  function screenGuard(target: number, x: number, y: number, coverWidth: number): number {
    const index = target - level.sites.length
    const goal = guards[index]
    if (!shields.length || goal.airborne || combatRole(settlement[index]) === role.shieldbearer) return target
    for (const j of shields) {
      const cover = guards[j]
      if (!cover.hp || cover.airborne || (cover.x - goal.x) ** 2 + (cover.y - goal.y) ** 2 > 23 ** 2
        || !screens(x, y, goal.x, goal.y, cover.x, cover.y, cover.facing, coverWidth ? 16 : 7)) continue
      return level.sites.length + j
    }
    return target
  }

  function snapshot(tick: number, native: (role: number, x: number, y: number) => boolean): GuardSnapshot[] {
    let end = posts
    for (const index of active) end = Math.max(end, index + 1)
    const frame: GuardState[] = []
    for (let index = 0; index < end; index++) {
      const g = { ...guards[index] }
      frame.push(g)
      if (!g.hp) continue
      g.onHomeland = native(combatRole(settlement[index]), g.x, g.y)
      if (g.attackTick < -1) {
        const age = tick + g.attackTick + 1
        g.x += passOffset(g.facing, g.runPhase, age, 0)
        g.y += passOffset(g.facing, g.runPhase, age, 1)
        g.runPhase = age % 12
        g.attackTick = -1
      } else if (g.attackTick >= 0) {
        const powerIndex = mixedPowers.get(index)?.index
        if (powerIndex) g.powerIndex = powerIndex
      } else if (!Number.isNaN(buffers.marchFacing[index])) g.facing = buffers.marchFacing[index]
    }
    formations?.march(tick, (k, phase) => { frame[k].runPhase = phase })
    return frame
  }

  function save(tick: number) {
    const slots = guards.map((g, i) => g.spawnedAt || level.guards[i].reserveFor === undefined ? { ...g } : undefined)
    const ready = Array.from(reserves.values(), site => site.ready)
    const { locked, backing, patrolEnds, restUntil, marchFacing, turnTicks } = buffers
    return {
      ...(guards.length > posts && { templates: guards.slice(posts).map(g => g.template!) }),
      slots, ready, active: active.slice(), powers: saveCycles(mixedPowers),
      formations: formations?.save(guards.length, tick),
      locked: locked.slice(0, guards.length), backing: backing.slice(0, guards.length),
      ...(level.town && { maxHp: settlement.map(spec => spec.body.maxHp) }),
      ...(opponents.size && { opponents: new Map(opponents) }),
      patrolEnds: patrolEnds.slice(0, guards.length), restUntil: restUntil.slice(0, guards.length),
      marchFacing: marchFacing.slice(0, guards.length), turnTicks: turnTicks.slice(0, guards.length),
      landings: landings.slice(), recruitPosts: recruitPosts.slice(), activities: activities.slice(),
      raid: raid && { view: raid.view, offsets: raid.offsets.slice() },
    }
  }

  function restore(saved: ReturnType<typeof save>, tick: number) {
    if (saved.slots.length !== guards.length || saved.ready.length !== reserves.size
      || (saved.maxHp && (!level.town || saved.maxHp.length !== guards.length || saved.maxHp.some(n => !Number.isSafeInteger(n) || n < 1)))
      || saved.patrolEnds.length !== guards.length || saved.patrolEnds.some((end, i) => end >= (level.guards[i].patrol?.length ?? 1))
      || saved.active.some(i => !saved.slots[i]) || new Set(saved.active).size !== saved.active.length) {
      throw new RangeError('Saved defenders do not match this settlement.')
    }
    for (const [i, g] of saved.slots.entries()) {
      if (g) {
        const powers = settlement[i].powers
        const cycle = saved.powers.get(i)
        const maxHp = settlement[i].body.maxHp
        const original = level.town && saved.maxHp ? saved.maxHp[i] : maxHp
        const hunt = g.guardianHunt
        if (hunt !== undefined && (!hunt || level.town || settlement[i].art !== 'legendary'
          || (hunt.returning !== undefined && hunt.returning !== true)
          || !Number.isSafeInteger(hunt.retaliateUntil) || hunt.retaliateUntil < 0
          || !Number.isSafeInteger(hunt.focusedUntil) || hunt.focusedUntil < hunt.retaliateUntil)) {
          throw new RangeError('Invalid saved guardian hunt.')
        }
        if (g.template !== guards[i].template || !(g.hp >= 0 && g.hp <= original && Number.isFinite(g.x) && Number.isFinite(g.y))
          || (g.hp && powers.length > 1 && (!cycle || cycle.readyAt.length !== powers.length || !powers[cycle.index]))) {
          throw new RangeError('Invalid saved defender.')
        }
        Object.assign(guards[i], g)
        if (original !== maxHp) guards[i].hp = Math.ceil(g.hp * maxHp / original)
      }
      landings[i] = saved.landings[i]
      recruitPosts[i] = saved.recruitPosts[i]
      activities[i] = saved.activities[i]
    }
    cells.clear()
    // Keep deployment order for target ties. Civilian placement may already have built the original grid.
    active = saved.active
    targets = [...level.sites.keys(), ...active.map(i => level.sites.length + i)]
    occupancy = undefined
    let slot = 0
    for (const site of reserves.values()) site.ready = saved.ready[slot++]
    mixedPowers.clear()
    for (const [index, cycle] of saved.powers) mixedPowers.set(index, cycle)
    for (const key of Object.keys(buffers) as (keyof typeof buffers)[]) {
      if (saved[key].length !== guards.length) throw new RangeError('Invalid saved guard state length.')
      buffers[key].set(saved[key])
    }
    opponents.clear()
    if (saved.opponents) {
      for (const [key, post] of saved.opponents) {
        if (!Number.isInteger(key) || key < foreignPost || key >= foreignPost + guards.length ||
          !Number.isFinite(post.x) || !Number.isFinite(post.y) || !Number.isInteger(post.index) || post.index < 0 ||
          !Number.isInteger(post.spawnedAt) || post.spawnedAt < 0) throw new RangeError('Invalid saved guard target.')
        opponents.set(key, post)
      }
    }
    raid = saved.raid
    if (raid) entrance = raidEntrance(level, raid.view, raid.offsets)
    if (saved.formations) {
      if (!formations) throw new RangeError('Unexpected saved garrison formations.')
      formations.restore(saved.formations, guards.length, tick)
    }
  }

  return {
    guards, hunt, detours, opponents, landings, mixedPowers, activities, sentries, postFacing, drillMedics, blockedExit, recruitPosts, prepareSlots, equip,
    get locked() { return buffers.locked }, get backing() { return buffers.backing }, get patrolEnds() { return buffers.patrolEnds },
    get restUntil() { return buffers.restUntil }, get marchFacing() { return buffers.marchFacing }, get turnTicks() { return buffers.turnTicks },
    producer: (tower: number) => reserves.get(tower)!,
    get occupancy() { return active.length ? occupancy ??= indexGuards() : undefined },
    formations, marchTarget, get entrance() { return entrance },
    guardBlocker, clearGuards, occupiedByNeighbor, moveGuard, enterClearing, mobilize, dismiss, deploy, fallen, training, screenGuard, snapshot, save, restore,
    meleeTargets, get active() { return active }, get targets() { return targets },
  }
}

export type AllyFilter = (x: number, y: number, size: number, hurt: boolean) => boolean

export type GuardActions = {
  readonly neighbors: readonly District[]
  readonly timers: ReturnType<typeof createConditions>['timers']
  readonly attackerCount: number
  readonly wizardOffset: number
  stomp: (index: number, previous: number, phase: number) => void
  clearMarch: (x: number, y: number, goal: Point, size: number) => boolean
  clearPassage: (from: Point, x: number, y: number, size: number) => boolean
  clearSites: (x: number, y: number, end: Point, size: number) => boolean
  ground: (x: number, y: number, size: number) => boolean
  clear: (x: number, y: number, size: number, self: GuardSnapshot, layer: 'ground' | 'air') => boolean
  land: (x: number, y: number, size: number, self: GuardSnapshot) => boolean
  visible: (from: Point, x: number, y: number) => boolean
  track: (offset: number) => number
  handle: (offset: number) => number
  troopRadius: (offset: number) => number
  troopOffset: (target: number) => number
  healingBudget: readonly number[]
  point: (target: number) => Point | undefined
  size: (target: number) => number
  airborne: (target: number) => boolean
  wounded: (target: number) => boolean
  approach: (x: number, y: number, goal: Point, size: number, range: ActionRange | undefined) => Point | undefined
  reachable: (x: number, y: number, goal: Point, size: number, route: ActionRoute) => Point | undefined
  flightLanding: ReturnType<typeof navigation>['flightLanding']
  dryLanding: ReturnType<typeof navigation>['dryLanding']
  pace: (x: number, y: number) => number
  gallop: (index: number, x: number, y: number) => void
  charging: (index: number, x: number, y: number, dx: number, dy: number) => boolean
  priority: (role: number, gap: number, offset: number) => number
  paceFor: (index: number) => number
  cue: (x: number, y: number) => void
  engage: () => void
  apply: (index: number, power: Power, target: number, goal: Point | undefined) => void
}

export function advanceGuards(
  level: BattleInput, state: ReturnType<typeof createGuards>,
  units: Float32Array, grid: ReturnType<typeof createGrid>, actions: GuardActions, tick: number, wartime: boolean,
): void {
  const specs = level.unitSpecs.settlement
  const attackers = actions.attackerCount > 0 || actions.wizardOffset >= 0
  const district = level.district ?? level
  const { guards, locked, backing, landings, mixedPowers, patrolEnds } = state
  const { ground, clear, land, priority, paceFor, cue, visible, track, handle, troopRadius, healingBudget, wounded, approach, reachable, pace, flightLanding, dryLanding } = actions
  const friendly = !!level.town
  const rivals = actions.neighbors
  const intruders = wartime && rivals.length ? invadingGuards(district, rivals) : undefined
  const external = (key: number) => opponent(state.opponents.get(key), rivals)
  const size = (key: number) => key < foreignPost ? actions.size(key) : external(key)?.spec.body.radius ?? 0
  const airborne = (key: number) => key < foreignPost ? actions.airborne(key) : !!external(key)?.guard.airborne
  function point(key: number) {
    if (key < foreignPost) return actions.point(key)
    const foe = external(key)
    if (foe) return { x: foe.guard.x + foe.district.x, y: foe.guard.y + foe.district.y }
  }
  function apply(k: number, power: Power, target: number, goal: Point | undefined) {
    if (target < foreignPost) return actions.apply(k, power, target, goal)
    const foe = external(target)
    if (foe && power.shape !== 'heal') {
      const { district, guard, index } = foe
      const { x, y, facing } = guards[k]
      const from = { x: x - district.x, y: y - district.y }
      if (!guard.airborne && !district.military.visible(guard, from.x, from.y)) return
      const kind = combatRole(specs[k])
      district.military.strikeGuard(index, power, from, kind, {
        owner: level.sites.length + k, timers: actions.timers, friendly, offset: district,
        radius: specs[k].body.radius, facing, tick,
      })
      if (friendly && kind === role.harpy && !guard.hp && rank(level.upgrades, 'demons.flier.takeoff')) {
        const { radius } = specs[k].body
        if (clear(x, y, radius, guards[k], 'air') && grid.blocker(units, x, y, -1, radius, 'air') < 0) {
          guards[k].airborne = true
          actions.timers.soaring.set(level.sites.length + k, tick + 30)
        }
      }
      if (kind === role.demolition) actions.apply(k, power, noTarget, undefined)
    }
  }

  // Use the horde's crossing clock. The reserved endpoint is authoritative throughout the pass.
  function cross(k: number, x: number, y: number, length: number) {
    const g = guards[k]
    g.facing = Math.atan2(y - g.y, x - g.x)
    state.marchFacing[k] = NaN
    g.idleTicks = 0
    g.attackTick = -1 - tick
    g.runPhase = length
    state.moveGuard(k, x, y)
  }

  function bounds(k: number) {
    const { body, appearance, behavior } = specs[k]
    const edge = body.radius + 2 * radius
    const right = level.width / 2 - edge
    const top = Math.max(edge, (appearance.height + 16 - keepOverhang) / projection) - level.height / 2
    const bottom = level.height / 2 - edge
    return { home: level.guards[k], leash: wartime ? Infinity : behavior.leash, right, top, bottom, key: postKey, contains, allows }
  }

  function exchange(k: number, j: number, post: PostBounds, destination: Point): boolean {
    const g = guards[k], ally = guards[j]
    if (ally.attackTick !== -1 || ally.idleTicks < jamTicks || backing[j] || !paceFor(j)
      || specs[j].movement.kind === 'flight' || !withinPost(post, g, ally.x, ally.y)) return false
    const home = level.guards[j]
    const other = locked[j] !== noTarget ? point(locked[j]) : home.reserveFor !== undefined
      ? state.recruitPosts[j] : home.patrol?.[patrolEnds[j]] ?? home
    if (!other || !headOn(g, destination, ally, other)) return false
    const limit = bounds(j)
    if (locked[j] === noTarget && home.patrol && home.patrol.length > 2) limit.leash = Infinity
    if (!withinPost(limit, ally, g.x, g.y)) return false
    const size = specs[k].body.radius, otherSize = specs[j].body.radius
    const larger = Math.max(size, otherSize)
    const start = size > otherSize ? g : ally
    const end = size > otherSize ? ally : g
    if (size !== otherSize && state.guardBlocker(end.x, end.y, larger, g, undefined, ally) >= 0) return false
    const { x, y } = g
    if (!clearCrossing(start.x, start.y, end.x, end.y, (nx, ny) => actions.clearPassage(start, nx, ny, larger)
      && grid.blocker(units, nx, ny, -1, larger) < 0 && !state.occupiedByNeighbor(rivals, { x: nx, y: ny }, larger))) return false
    const length = Math.hypot(ally.x - x, ally.y - y)
    cross(k, ally.x, ally.y, -length)
    cross(j, x, y, -length)
    return true
  }

  function passArcher(k: number, j: number, dx: number, dy: number, speed: number): boolean {
    const g = guards[k], ally = guards[j], size = specs[k].body.radius
    const shot = specs[j].powers[0]
    if (specs[j].body.radius !== size || specs[j].powers.length !== 1 || shot.shape !== 'arrow' || !paceFor(j)
      || ally.attackTick < -1 || (ally.attackTick === -1 ? !backing[j] : ally.attackTick < shot.ticks - passTicks)) return false
    const { x, y } = g
    const across = ally.x - x, down = ally.y - y
    if (across * dx + down * dy <= size * speed) return false
    const distance = Math.hypot(across, down)
    const mx = x + across / 2, my = y + down / 2, swept = size + distance / 2
    if (grid.blocker(units, mx, my, -1, swept) >= 0 || state.occupiedByNeighbor(rivals, { x: mx, y: my }, swept)
      || !actions.clearPassage({ x: mx, y: my }, mx, my, swept)) return false
    cross(k, ally.x, ally.y, distance)
    cross(j, x, y, distance)
    return true
  }

  function pounce(k: number, post: PostBounds, goal: Point, distance: number, gap: number, speed: number, phase: number) {
    const g = guards[k], size = specs[k].body.radius
    const friends = state.occupancy!
    const dx = (goal.x - g.x) / distance, dy = (goal.y - g.y) / distance
    if (friends.grid.blocker(friends.units, g.x + dx * speed, g.y + dy * speed, 2 * k, size) < 0) return false
    const length = gap - 1
    const x = g.x + dx * length, y = g.y + dy * length
    if (!withinPost(post, g, x, y) || !clear(x, y, size, g, 'ground') || !actions.clearSites(g.x, g.y, { x, y }, size)) return false
    // Pounce can cross a friendly rank, but cannot skip over an enemy to reach wounded prey.
    for (const district of rivals) {
      const enemy = district.military.defenders
      if (!enemy) continue
      for (let d = length; d > 0; d -= size) {
        if (enemy.grid.within(enemy.units, g.x + dx * d - district.x, g.y + dy * d - district.y, size, 'placement').length) return false
      }
    }
    if (!land(x, y, size, g) || grid.blocker(units, x, y, -1, size) >= 0) return false
    cue(g.x, g.y)
    g.facing = Math.atan2(dy, dx)
    g.idleTicks = 0
    g.runPhase = advanceRun(phase, length, specs[k].runPhasePerUnit)
    state.moveGuard(k, x, y)
    return true
  }

  // Fill the outside of the fan first so later recruits can still walk straight out.
  function recruitPost(k: number, post: PostBounds, tower: number): Point | undefined {
    const { door, slots } = state.producer(tower)
    const { home } = post
    const size = specs[k].body.radius
    const gap = 2 * size + 1
    const angles = [Math.atan2(home.x - door.x, home.y - door.y), ...postAngles]
    const outer = Math.max(2 * gap, Math.hypot(home.x - door.x, home.y - door.y))
    // Expand the formation as new waves arrive, keeping a return spot for each
    // recruit still in combat without excluding the inner ranks at tight exits.
    const distances = [outer, (outer + gap) / 2, gap]
    for (let rank = 3; rank <= Math.ceil(Math.sqrt(slots.length)); rank++) {
      if (rank * gap > outer) distances.unshift(rank * gap)
    }
    for (const distance of distances) {
      for (const turn of angles) {
        const x = door.x + distance * Math.sin(turn), y = door.y + distance * Math.cos(turn)
        if (!withinPost(post, home, x, y) || state.blockedExit(x, y, size)
          || grid.blocker(units, x, y, -1, size) >= 0 || !clear(x, y, size, guards[k], 'ground')) continue
        const end = { x, y }
        if (!actions.clearSites(guards[k].x, guards[k].y, end, size)) continue
        if (state.active.some(j => {
          if (j === k || specs[j].art === 'legendary') return false
          const clearance = (size + specs[j].body.radius) ** 2
          // Keep the post reserved while its owner pursues an attacker.
          const assigned = state.recruitPosts[j]
          if (assigned && (assigned.x - x) ** 2 + (assigned.y - y) ** 2 < clearance) return true
          return !guards[j].airborne && distanceToSegmentSquared(guards[j], guards[k], end) < clearance
        })) continue
        return end
      }
    }
  }

  function ally(self: number, x: number, y: number, accept?: AllyFilter): number {
    let best = Infinity, target = noTarget
    for (const k of state.active) {
      const guard = guards[k]
      if (self === k || !guard.hp || !healingBudget[k]) continue
      const hurt = wounded(level.sites.length + k)
      const { powers, body } = specs[k]
      const distance = (x - guard.x) ** 2 + (y - guard.y) ** 2
      const score = distance + (hurt ? 0 : allyNotice ** 2)
      if (distance > allyNotice ** 2 || score >= best || (accept ? !accept(guard.x, guard.y, body.radius, hurt) : !hurt && !canAttack(powers))) continue
      target = level.sites.length + k
      best = score
    }
    return target
  }

  function prefersTarget(kind: number): boolean {
    return kind === role.harpy || kind === role.hellhound || kind === role.demolition || kind === role.maw
  }

  function preferredTarget(kind: number, gap: number, target: number): boolean {
    return target < foreignPost && prefersTarget(kind) && priority(kind, gap, actions.troopOffset(target)) > 0
  }

  // Nearby fighters pick their own targets. Distant responders in the same cell
  // share a destination without scanning the empty grid across a metropolis.
  const destinations = new Map<number, number>()
  const inDistrict = (x: number, y: number) => Math.abs(x) <= district.width / 2 && Math.abs(y) <= district.height / 2
  function keepTarget(target: number, canAimUp: boolean) {
    if (target >= noTarget) return false
    const goal = point(target)
    return !!goal && inDistrict(goal.x, goal.y) && (canAimUp || !airborne(target))
  }

  function invader(k: number, power: Power): number {
    if (!wartime || !attackers) return noTarget
    const g = guards[k], current = locked[k]
    const canAimUp = reachesAir(power, specs[k].movement)
    // Local threats are handled immediately. Spread the first long routes across the alarm.
    if (level.cityWall?.bastion && current === noTarget && (tick + k) % 12) return noTarget
    if ((tick + k - 1) % 6 && keepTarget(current, canAimUp)) return current
    const col = Math.floor(g.x / 96), row = Math.floor(g.y / 96)
    const key = (row * 65536 + col) * 2 + Number(canAimUp)
    const cached = destinations.get(key)
    if (cached !== undefined && (cached === noTarget || point(cached))) return cached
    let best = Infinity, offset = -1
    function consider(i: number) {
      const x = units[i], y = units[i + 1]
      const d = (x - g.x) ** 2 + (y - g.y) ** 2
      if (d >= best || (!canAimUp && grid.inAir(i))) return
      if (!inDistrict(x, y)) return
      best = d
      offset = i
    }
    const end = actions.attackerCount * stride
    for (let i = 0; i < end; i += stride) consider(i)
    if (actions.wizardOffset >= 0) consider(actions.wizardOffset)
    const target = offset < 0 ? noTarget : track(offset)
    destinations.set(key, target)
    return target
  }

  function nearestEnemy(
    k: number, power: Power, home: Point, accept?: (offset: number, gap: number, visible: boolean) => boolean, candidates?: readonly number[],
  ): number {
    if (!attackers) return noTarget
    const g = guards[k], { behavior, body, movement } = specs[k]
    const kind = combatRole(specs[k])
    const prefers = prefersTarget(kind)
    const airStrike = strikesInFlight(movement)
    const canAimUp = reachesAir(power, movement)
    const current = locked[k]
    if (wartime && !accept && (tick + k - 1) % 4 && keepTarget(current, canAimUp)) return current
    let best = Infinity, offset = -1, seen = false
    // Include trained archers firing from just outside the usual alarm range.
    const aggro = g.guardianHunt ? 192 : behavior.aggro
    const extended = power.shape === 'arrow' ? power.trigger + body.radius + Math.hypot(g.x - home.x, g.y - home.y) : 0
    for (const i of candidates ?? grid.within(units, home.x, home.y, Math.max(aggro, extended), 'body')) {
      const above = grid.inAir(i)
      if (above && !canAimUp) continue
      const dx = units[i] - g.x, dy = units[i + 1] - g.y
      const targetRadius = troopRadius(i)
      const gap = Math.sqrt(dx * dx + dy * dy) - targetRadius
      const score = gap - (prefers ? priority(kind, gap, i) : 0)
      if (seen && score >= best) continue
      const hasSight = (airStrike && g.airborne) || above || visible(g, units[i], units[i + 1])
      if (seen && !hasSight) continue
      if (!hasSight && score >= best) continue
      if ((extended || candidates) && (units[i] - home.x) ** 2 + (units[i + 1] - home.y) ** 2 > (aggro + targetRadius) ** 2
        && (!extended || gap > power.trigger + body.radius || !hasSight)) continue
      if (accept && !accept(i, gap - body.radius, hasSight)) continue
      offset = i
      best = score
      seen = hasSight
    }
    return offset < 0 ? noTarget : track(offset)
  }

  function guardianTarget(k: number, power: Power): number {
    const guard = guards[k], hunt = guard.guardianHunt
    const responder = state.hunt?.responder
    if (responder?.guard === guard) {
      if (!wartime || !actions.attackerCount) return noTarget
      const canAimUp = reachesAir(power, specs[k].movement)
      if (tick % 30 && keepTarget(locked[k], canAimUp)) return locked[k]
      if (tick % 6) return noTarget
      const offset = responder.target(units, actions.attackerCount, i => canAimUp || !grid.inAir(i))
      return offset < 0 ? noTarget : track(offset)
    }
    if (!hunt || hunt.returning || actions.wizardOffset < 0) return noTarget
    if (tick < hunt.retaliateUntil) {
      const soldier = nearestEnemy(k, power, guard, i => i !== actions.wizardOffset)
      if (soldier !== noTarget) return soldier
      guard.guardianHunt = { retaliateUntil: tick, focusedUntil: tick + focusTicks }
    }
    return track(actions.wizardOffset)
  }

  function advanceMixed(k: number, cycle: PowerCycle, post: PostBounds): boolean {
    const g = guards[k], home = wartime ? g : post.home
    const { body, behavior, movement, powers } = specs[k]
    const current = powers[cycle.index], target = locked[k], frame = g.attackTick
    const airStrike = strikesInFlight(movement)
    const canAim = (power: Power, goal: Point, target: number, backing: boolean) => {
      const gap = Math.hypot(goal.x - g.x, goal.y - g.y) - size(target) - body.radius
      const above = airborne(target)
      return gap <= power.trigger && !retreating(power, gap, backing)
        && (!above || power.shape === 'heal' || reachesAir(power, movement))
        && ((airStrike && g.airborne) || above || visible(g, goal.x, goal.y))
    }
    const release = (power: Power, target: number, goal: Point | undefined) => {
      recordRelease(cycle, power, tick)
      apply(k, power, target, goal)
    }

    if (windingUp(current, g.attackTick)) {
      const goal = point(target)
      if (current.shape === 'forwardCircle' || (goal && canAim(current, goal, target, false)
        && (current.shape !== 'heal' || wounded(target)))) {
        if (goal && current.shape !== 'forwardCircle') g.facing = Math.atan2(goal.y - g.y, goal.x - g.x)
        if (++g.attackTick === actionFrame(current)) release(current, target, goal)
        return true
      }
      g.attackTick = -1
    }

    const search = searchPowers(cycle, k + tick - 1, current, frame)
    let enemies: readonly number[] | undefined
    const nearbyEnemies = () => {
      if (!attackers) return []
      if (enemies) return enemies
      let range = behavior.aggro
      const extra = body.radius + Math.hypot(g.x - home.x, g.y - home.y)
      for (const power of powers) if (power.shape === 'arrow') range = Math.max(range, power.trigger + extra)
      return enemies = grid.within(units, home.x, home.y, range, 'body')
    }
    const valid = (power: Power, target: number) => !!point(target)
      && (power.shape === 'heal' ? wounded(target) : !airborne(target) || reachesAir(power, movement))
    const canStart = (power: Power, index: number, candidate: number) => {
      const goal = point(candidate)
      return (!g.airborne || (airStrike && power.shape !== 'heal')) && !!goal && (power.shape !== 'heal' || wounded(candidate))
        && canAim(power, goal, candidate, cycle.index === index && !!backing[k] && candidate === target)
    }
    const canReach = (power: Power, x: number, y: number, size: number, retreat: boolean) => {
      const range = pursuitRange(power, size + body.radius, power.trigger, Math.hypot(x - g.x, y - g.y), retreat)
      if (Math.hypot(x - home.x, y - home.y) > post.leash + range.max) return false
      return movement.kind === 'flight' || !!reachable(g.x, g.y, { x, y }, body.radius, { range, post })
    }
    const choice = choosePower(cycle, powers, tick, search, (power, index) => {
      if (g.airborne && (!airStrike || power.shape === 'heal')) return noTarget
      if (power.shape === 'heal') {
        return ally(k, g.x, g.y, (x, y, size, hurt) => hurt && Math.hypot(x - g.x, y - g.y) - size - body.radius <= power.trigger
          && visible(g, x, y))
      }
      const retreat = cycle.index === index && !!backing[k]
      return nearestEnemy(k, power, home, (i, gap, sight) => sight && gap <= power.trigger
        && !retreating(power, gap, retreat && handle(i) === target), nearbyEnemies())
    }, (power, index) => {
      if (power.shape === 'heal') return ally(k, g.x, g.y, (x, y, size, hurt) => hurt && canReach(power, x, y, size, false))
      const nearby = nearestEnemy(k, power, home, i => canReach(power, units[i], units[i + 1], troopRadius(i),
        cycle.index === index && !!backing[k] && handle(i) === target), nearbyEnemies())
      if (nearby !== noTarget) return nearby
      const distant = invader(k, power), goal = point(distant)
      return goal && canReach(power, goal.x, goal.y, size(distant), false) ? distant : noTarget
    }, valid, canStart)

    if (cycle.index !== choice.index || target !== choice.target) {
      cycle.index = choice.index
      locked[k] = choice.target
      g.attackTick = -1
      backing[k] = 0
      if (choice.target !== noTarget && target !== choice.target) {
        landings[k] = undefined
        cycle.landingSearch = landingSearch()
      }
    }
    const power = powers[choice.index]
    if (choice.start) {
      const goal = point(choice.target)!
      g.facing = Math.atan2(goal.y - g.y, goal.x - g.x)
      const gap = Math.hypot(goal.x - g.x, goal.y - g.y) - size(choice.target)
      const kind = combatRole(specs[k])
      const quick = quickWindup(kind, g.runPhase >= 0)
      g.idleTicks = 0
      g.runPhase = -1
      g.attackTick = Math.min(Math.max(0, actionFrame(power) - 1), quick)
      if (quick || (power.shape !== 'heal' && preferredTarget(kind, gap, choice.target))) cue(g.x, g.y)
      backing[k] = 0
      if (power.shape !== 'heal') {
        actions.engage()
        if (airStrike && !g.airborne && clear(g.x, g.y, body.radius, g, 'air')
          && grid.blocker(units, g.x, g.y, -1, body.radius, 'air') < 0) g.airborne = true
      }
      if (actionFrame(power) === 0) release(power, choice.target, goal)
      return true
    }
    const goal = g.attackTick >= 0 && point(choice.target)
    if (goal && g.attackTick + 1 < power.ticks && canAim(power, goal, choice.target, false)) {
      g.attackTick++
      if (airStrike && g.attackTick >= power.impactTick + 5 && land(g.x, g.y, body.radius, g)
        && grid.blocker(units, g.x, g.y, -1, body.radius) < 0) g.airborne = false
      return true
    }
    g.attackTick = -1
    return false
  }

  const { formations, entrance } = state
  if (formations && !(tick % 4)) {
    formations.advance(guards.length, tick, {
      point: (target, x) => target === raidTarget ? entrance?.course?.(x) : point(target),
      sizeOf: target => target === raidTarget ? 0 : size(target),
      clear: actions.clearMarch,
    })
  }
  for (const k of state.active) {
    const g = guards[k]
    if (!g.hp) continue
    if (g.attackTick < -1) {
      if (tick + g.attackTick + 1 < crossingTicks(g.runPhase)) continue
      g.attackTick = -1
      g.runPhase = 0
    }
    g.rest = undefined
    const pendingTurn = state.turnTicks[k]
    state.turnTicks[k] = 0
    if (g.attackTick >= 0) state.marchFacing[k] = NaN
    const home = level.guards[k]
    const { body, movement, powers } = specs[k]
    const flying = movement.kind === 'flight'
    const colossal = specs[k].art === 'legendary'
    let speedFactor = paceFor(k)
    const kind = combatRole(specs[k])
    const mixed = powers.length > 1 ? mixedPowers.get(k)! : undefined
    const post = bounds(k)
    const { top, bottom, right } = post
    const { patrol } = home
    const recruit = home.reserveFor !== undefined
    const previousTarget = locked[k]
    // Reserve a return destination before combat can draw a new recruit away from its door.
    if (recruit && tick === g.spawnedAt + 1) state.recruitPosts[k] = recruitPost(k, post, home.reserveFor)
    if (!speedFactor) continue
    if (mixed && advanceMixed(k, mixed, post)) {
      state.activities[k] = undefined
      continue
    }
    const power = powers[mixed?.index ?? 0]
    const airStrike = strikesInFlight(movement)
    const attacksInAir = airStrike && power.shape !== 'heal'
    const canAimUp = reachesAir(power, movement)
    const freeGround = (x: number, y: number) => land(x, y, body.radius, g) && grid.blocker(units, x, y, -1, body.radius) < 0
    const sees = (goal: Point, above: boolean) => colossal || (airStrike && g.airborne) || above || visible(g, goal.x, goal.y)
    if (g.attackTick >= 0) {
      g.attackTick++
      if (g.attackTick === actionFrame(power) || (friendly && kind === role.archer &&
        g.attackTick === actionFrame(power) + 6 && rank(level.upgrades, 'humans.archer.firingRate'))) {
        const goal = point(locked[k])
        const gap = goal ? Math.hypot(goal.x - g.x, goal.y - g.y) - size(locked[k]) - body.radius : Infinity
        const above = goal && airborne(locked[k])
        if ((!g.airborne || attacksInAir) && (power.shape === 'forwardCircle' || (goal && (!above || canAimUp)
          && gap <= power.trigger && !retreating(power, gap, false) && sees(goal, !!above)))) {
          if (airStrike && goal && power.shape !== 'forwardCircle') g.facing = Math.atan2(goal.y - g.y, goal.x - g.x)
          apply(k, power, locked[k], goal)
          if (kind === role.judge) g.airborne = false
        }
        if (!g.hp) continue
      }
      if (airStrike && g.airborne && g.attackTick >= power.impactTick + 5 && freeGround(g.x, g.y)) g.airborne = false
      if (g.attackTick >= power.ticks) g.attackTick = -1
      else if (kind !== role.lord || !lordAdvance(power, g.attackTick)) continue
    }
    if (kind === role.judge) g.airborne = true

    const exit = recruit && state.blockedExit(g.x, g.y, body.radius)
    let target: number
    if (colossal && state.hunt) target = guardianTarget(k, power)
    else if (mixed) target = locked[k]
    else if (power.shape === 'heal') {
      // Following a healthy ally would block a recruit exit or break the drill ranks.
      const hold = recruit ? !attackers || exit : !wartime && state.drillMedics.includes(k)
      target = ally(k, g.x, g.y, hold ? (_x, _y, _size, hurt) => hurt : undefined)
    } else {
      target = nearestEnemy(k, power, wartime ? g : home)
      if (target === noTarget) target = invader(k, power)
    }
    if (!g.guardianHunt && target === noTarget && rivals.length && power.shape !== 'heal') {
      const previous = state.opponents.get(locked[k])
      target = skirmishTarget(rivals, state.opponents, k, g, specs[k], power, intruders, actions.engage, visible)
      if (previous && previous !== state.opponents.get(target)) formations?.remove(k)
    }
    if (target < foreignPost && state.opponents.size) state.opponents.delete(foreignPost + k)
    const goal = point(target)
    if (!mixed && locked[k] !== target) {
      locked[k] = target
      backing[k] = 0
    }
    if (previousTarget !== target) g.idleTicks = 0
    if (!mixed && g.airborne && !goal) landings[k] = undefined
    let destination: Point = goal ?? home
    if (g.guardianHunt?.returning) {
      if (Math.hypot(g.x - home.x, g.y - home.y) < .01) g.guardianHunt = undefined
    } else if (!goal && patrol) {
      const index = patrolEnds[k], current = patrol[index]
      if (Math.hypot(current.x - g.x, current.y - g.y) < .01) {
        const next = (index + 1) % patrol.length
        const from = patrol[(index + patrol.length - 1) % patrol.length]
        const reversing = from.x === patrol[next].x && from.y === patrol[next].y
        if (!reversing || g.idleTicks >= 18) {
          patrolEnds[k] = next
          g.idleTicks = 0
        }
      }
      destination = patrol[patrolEnds[k]]
      if (patrol.length > 2) post.leash = Infinity
    }
    const canLand = (x: number, y: number) => withinPost(post, g, x, y)
      && freeGround(x, y)
    const previous = landings[k]
    let landing: Point | undefined
    if (mixed && g.airborne && !goal) {
      const choice = dryLanding(g.x, g.y, home, body.radius, tick, mixed.landingSearch, previous?.choice, canLand)
      landings[k] = choice && { target: noTarget, choice }
      landing = choice?.point
      if (landing) destination = landing
    }
    const phase = g.runPhase
    g.runPhase = -1
    g.idleTicks++
    if (recruit && !goal && !g.airborne) {
      if ((!state.recruitPosts[k] || exit) && g.idleTicks % 30 === 0) {
        state.recruitPosts[k] = recruitPost(k, post, home.reserveFor) ?? state.recruitPosts[k]
      }
      const assigned = state.recruitPosts[k]
      if (!assigned) continue
      destination = assigned
    }
    const watch = state.postFacing[k]
    if (watch !== undefined && !goal && !colossal && !g.airborne && g.x === home.x && g.y === home.y) {
      g.facing = watch
      state.marchFacing[k] = NaN
      continue
    }
    const wandering = !colossal && !recruit && !goal && !home.patrol && watch === undefined && !g.airborne
    if (wandering && tick < state.restUntil[k]) continue
    const distanceHome = wandering ? Math.hypot(home.x - g.x, home.y - g.y) : Infinity
    const nearby = distanceHome < 32 && visible(g, home.x, home.y)
    let walk: Walk | undefined
    if (nearby && !attackers && !state.sentries[k] && distanceHome <= idleRadius + 1) {
      let activity = state.activities[k]
      if (!activity || tick >= activity.until) {
        const previous = activity
        activity = state.activities[k] = nextActivity(home, g, k + 1, tick, activity, 'guard')
        if (previous && !activity.walk && activity.pose === rest.stand && activity.start === tick) {
          g.facing = idleFacing(level.seed, k, tick)
          state.marchFacing[k] = NaN
        }
      }
      g.rest = restPose(activity, tick)
      if (!activity.walk || tick < activity.start || (tick > activity.start && phase < 0)) continue
      walk = activity.walk
    } else {
      state.activities[k] = undefined
      if (wandering) walk = postWalk(home, k + 1, tick)
    }
    if (walk && nearby) {
      const next = idleStep(g.x, g.y, walk)
      if (!next || state.blockedExit(next.x, next.y, body.radius) || !withinPost(post, g, next.x, next.y)
        || grid.blocker(units, next.x, next.y, -1, body.radius) >= 0
        || !clear(next.x, next.y, body.radius, g, 'ground')) {
        if (!state.activities[k]) state.restUntil[k] = walk.until
        continue
      }
      g.facing = Math.atan2(walk.y - g.y, walk.x - g.x)
      state.marchFacing[k] = NaN
      g.runPhase = advanceRun(phase, next.length, specs[k].runPhasePerUnit)
      g.idleTicks = 0
      state.moveGuard(k, next.x, next.y)
      continue
    }
    if (walk && ground(walk.x, walk.y, body.radius)) destination = walk
    let tx = destination.x - g.x, ty = destination.y - g.y
    const goalDistance = Math.hypot(tx, ty)
    let distance = goalDistance
    if (attacksInAir && goal && !g.airborne && clear(g.x, g.y, body.radius, g, 'air')
      && grid.blocker(units, g.x, g.y, -1, body.radius, 'air') < 0) g.airborne = true
    if (mixed && !goal) {
      if (g.airborne && !landing) continue
      if (!g.airborne && landings[k]?.target === noTarget) {
        if (!ground(destination.x, destination.y, body.radius) || !canLand(destination.x, destination.y)) continue
        landings[k] = undefined
      }
    }

    const contact = goal ? body.radius + size(target) : 0
    const gap = goal ? distance - contact : Infinity
    const soaring = friendly && kind === role.harpy && g.airborne && (actions.timers.soaring.get(level.sites.length + k) ?? 0) > tick
    if (soaring) {
      if (gap <= power.trigger || !goal) continue
      speedFactor *= 2
    }
    if (friendly && kind === role.harpy && gap > power.trigger && gap < 80 && rank(level.upgrades, 'demons.flier.firstHit')) speedFactor = 2
    if (friendly && kind === role.hellhound && target >= foreignPost && goal) {
      const foe = external(target)
      if (foe && foe.guard.hp < foe.spec.body.maxHp) {
        if (rank(level.upgrades, 'demons.fast.sprint')) speedFactor *= 1.5
        if (gap > 2 * body.radius && gap <= 36 && rank(level.upgrades, 'demons.fast.leap')
          && pounce(k, post, goal, distance, gap, body.speed * speedFactor, phase)) continue
      }
    }
    const retreat = (!g.airborne || attacksInAir) && retreating(power, gap, !!backing[k])
    backing[k] = Number(retreat)
    const trail = entrance?.waypoint?.(k, g, goal)
    const slot = !retreat && phase >= 0 && (goal || trail) && formations?.steer(k, state.marchTarget(k), g.x, g.y, gap, tick)
    if (!slot && g.attackTick < 0 && goal && (attacksInAir || !g.airborne) && !retreat && gap <= power.trigger && sees(goal, airborne(target))) {
      if (mixed || (power.shape === 'heal' && !wounded(target))) continue
      const direction = Math.atan2(ty, tx)
      g.facing = kind === role.lord ? turnLord(g.facing, direction) : direction
      if (g.facing !== direction) continue
      g.idleTicks = 0
      g.attackTick = Math.min(Math.max(0, actionFrame(power) - 1), quickWindup(kind, phase >= 0))
      if (g.attackTick || (power.shape !== 'heal' && preferredTarget(kind, distance - size(target), target))) cue(g.x, g.y)
      if (power.shape !== 'heal') actions.engage()
      if (actionFrame(power) === 0) apply(k, power, target, goal)
      continue
    }
    if (colossal) {
      if (distance < .001) continue
      const step = Math.min(body.speed * speedFactor, distance)
      const x = g.x + tx * step / distance, y = g.y + ty * step / distance
      const direction = Math.atan2(ty, tx)
      g.facing = kind === role.lord ? turnLord(g.facing, direction) : direction
      if (g.facing !== direction) continue
      g.idleTicks = 0
      g.runPhase = advanceRun(phase, step, specs[k].runPhasePerUnit)
      state.moveGuard(k, x, y)
      if (kind === role.lord) actions.stomp(k, phase, g.runPhase)
      continue
    }
    const coincidentRetreat = retreat && !distance
    if (coincidentRetreat) tx = distance = 1
    if (!distance && !g.airborne) continue

    // Keep attack checks live while a blocked march waits for a gap.
    const retry = tick + k
    if (!flying && !retreat && g.idleTicks > 1
      && (retry % 4 || (g.idleTicks > 8 && (goal ? gap : distance) > 48 && retry % 12))) continue

    const band = { min: contact + (power.shape === 'arrow' ? power.minRange : 0), max: contact + power.trigger }
    if (goal && g.airborne && !attacksInAir) {
      const choice = flightLanding(g.x, g.y, goal, band, body.radius, tick, previous?.target === target ? previous.choice : undefined,
        canLand, mixed?.landingSearch)
      landings[k] = choice && (choice === previous?.choice ? previous : { target, choice })
      landing = choice?.point
    }
    let waypoint = landing
    if (slot) {
      waypoint = slot
      speedFactor *= slot.speed
    } else if (mixed && goal && !flying) {
      const range = pursuitRange(power, contact, power.trigger, distance, retreat)
      waypoint = reachable(g.x, g.y, goal, body.radius, { range, post })
      if (!waypoint) continue
    } else if (!flying && !retreat) {
      // Share a distant turn across a few steps. A heavy guard unable to fit
      // through a gate should not flood the whole city for each new target in the same crowd.
      // Local attacks and movement collisions still use live positions.
      const end = trail ?? destination
      const far = level.cityWall?.bastion && distance > band.max + 96
      const longMarch = far && distance > band.max + 320
      const cached = level.cityWall?.bastion && state.detours.get(g)
      if (cached && tick < cached.until) {
        const drift = (end.x - cached.goal.x) ** 2 + (end.y - cached.goal.y) ** 2
        if (!cached.step && goal && distance > band.max + 32 && drift < 96 ** 2) continue
        if (cached.step && far && g.idleTicks === 1 && drift < (longMarch ? 80 : 32) ** 2
          && (g.x - cached.step.x) ** 2 + (g.y - cached.step.y) ** 2 > 8 ** 2) waypoint = cached.step
      }
      if (!waypoint) {
        waypoint = approach(g.x, g.y, end, body.radius, goal && !trail ? band : undefined)
        if (!waypoint) {
          if (level.cityWall?.bastion && goal && distance > band.max + 32) {
            state.detours.set(g, { goal: { x: end.x, y: end.y }, until: tick + (far ? 24 : 10) + k % 5 })
          }
          continue
        }
        if (far && waypoint !== end) {
          state.detours.set(g, { goal: { x: end.x, y: end.y }, step: waypoint, until: tick + (longMarch ? 18 + k % 8 : 5 + k % 4) })
        } else if (cached) state.detours.delete(g)
      }
      if (goal && waypoint === goal && phase >= 0) waypoint = formations?.spread(k, goal, actions.clearMarch) ?? goal
    }
    if (waypoint) {
      tx = waypoint.x - g.x
      ty = waypoint.y - g.y
      distance = Math.hypot(tx, ty)
      if (!distance) {
        if (landing) {
          if (friendly && kind === role.harpy && g.airborne) actions.timers.dives.set(level.sites.length + k, tick + 30)
          g.airborne = false
          if (goal || !mixed) landings[k] = undefined
          if (mixed) mixed.landingSearch = landingSearch()
        }
        continue
      }
    }
    if (!distance) {
      if (g.airborne && freeGround(g.x, g.y)) {
        if (friendly && kind === role.harpy) actions.timers.dives.set(level.sites.length + k, tick + 30)
        g.airborne = false
        landings[k] = undefined
      }
      continue
    }
    if (friendly && kind === role.knight && goal && rank(level.upgrades, 'humans.fast.chargeDamage')
      && actions.charging(k, g.x, g.y, tx / distance, ty / distance)) speedFactor *= 2
    const speed = (retreat && power.shape === 'arrow' ? power.retreatSpeed : body.speed * (flying ? 1 : pace(g.x, g.y))) * speedFactor
    let step = coincidentRetreat ? speed : Math.min(speed, distance)
    const routedRetreat = retreat && mixed && !flying
    const direction = retreat && !routedRetreat ? -1 : 1
    if (attacksInAir && goal && power.shape === 'arrow') step = Math.abs(boundFlightBowStep(power, gap, power.trigger, step * direction))
    const dx = tx * (step / distance) * direction, dy = ty * (step / distance) * direction
    if (retreat) {
      state.marchFacing[k] = NaN
      g.facing = Math.atan2(goal!.y - g.y, goal!.x - g.x)
    }
    let lastBlocker: GuardState | undefined, contactSquared = 0, ahead = -1
    for (const [cos, sin] of coincidentRetreat ? coincidentRetreatTurns : turns) {
      let x = g.x + dx * cos - dy * sin
      let y = g.y + dy * cos + dx * sin
      // On the way back to a post, don't undo the last sidestep through a crowd.
      if (walk && sin && phase >= 0 && front(x - g.x, y - g.y, g.facing) < 0) continue
      if (retreat) {
        x = retreatAxis(g.x, x, -right, right)
        y = retreatAxis(g.y, y, top, bottom)
        const towardX = routedRetreat ? goal!.x - g.x : tx, towardY = routedRetreat ? goal!.y - g.y : ty
        if (!coincidentRetreat && (x - g.x) * towardX + (y - g.y) * towardY > 0) continue
        if (Math.abs(x - g.x) + Math.abs(y - g.y) < step / 2) continue
      }
      if (!withinPost(post, g, x, y)) continue
      const above = flying && ((attacksInAir && !!goal) || (kind === role.harpy && !!goal && gap > power.trigger)
        || !ground(x, y, body.radius)
        || (!!g.airborne && ((!!landing && !(cos === 1 && step === distance)) || !freeGround(x, y))))
      if (lastBlocker && (x - lastBlocker.x) ** 2 + (y - lastBlocker.y) ** 2 < contactSquared) continue
      if (grid.blocker(units, x, y, -1, body.radius, above ? 'air' : undefined) >= 0) continue
      if (flying) {
        if (!(!above && g.airborne ? freeGround(x, y) : clear(x, y, body.radius, g, above ? 'air' : 'ground'))) continue
      } else {
        const blocker = state.guardBlocker(x, y, body.radius, g, undefined)
        if (blocker >= 0) {
          if (!sin) ahead = blocker
          lastBlocker = guards[blocker]
          contactSquared = (body.radius + specs[blocker].body.radius) ** 2
          continue
        }
        if (!actions.clearPassage(g, x, y, body.radius)) continue
      }
      if (coincidentRetreat) g.facing = Math.atan2(g.y - y, g.x - x)
      else if (!retreat) {
        state.turnTicks[k] = pendingTurn
        state.marchFacing[k] = marchAngle(state.marchFacing[k], dx, dy, state.turnTicks, k)
        g.facing = Math.atan2(y - g.y, x - g.x)
      }
      g.idleTicks = 0
      g.runPhase = advanceRun(phase, retreat ? -Math.hypot(x - g.x, y - g.y) : step, specs[k].runPhasePerUnit)
      if (flying) {
        const inFlight = g.airborne
        if (friendly && kind === role.harpy && inFlight && !above) actions.timers.dives.set(level.sites.length + k, tick + 30)
        g.airborne = above
        if (!g.airborne) {
          if (goal || !mixed || !landing) landings[k] = undefined
          if (mixed && inFlight) mixed.landingSearch = landingSearch()
        }
      }
      if (kind === role.knight && goal && !retreat) actions.gallop(k, g.x, g.y)
      state.moveGuard(k, x, y)
      break
    }
    if (ahead >= 0 && !retreat && g.idleTicks > 8 && wartime && goal && power.shape === 'single'
      && passArcher(k, ahead, dx, dy, step)) continue
    if (ahead >= 0 && !retreat && g.idleTicks >= jamTicks && retry % 12 === 0) {
      const end = squeeze(g.x, g.y, dx, dy, body.radius, goalDistance, g.idleTicks,
        (x, y) => withinPost(post, g, x, y) && grid.blocker(units, x, y, -1, body.radius) < 0
          && actions.clearPassage(g, x, y, body.radius) && !state.occupiedByNeighbor(rivals, { x, y }, body.radius),
        (x, y) => state.guardBlocker(x, y, body.radius, g, undefined), j => exchange(k, j, post, destination))
      if (end) cross(k, end.x, end.y, -Math.hypot(end.x - g.x, end.y - g.y))
    }
    if (mixed && landing && g.airborne && blockedLanding(mixed.landingSearch, previous?.choice.point, landing,
      Math.hypot(landing.x - g.x, landing.y - g.y), tick)) landings[k] = undefined
  }
}
