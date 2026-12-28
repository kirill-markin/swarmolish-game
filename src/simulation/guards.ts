import { keepOverhang, projection, radius, recruitDoor, towerSpec, type GuardHome, type GuardSnapshot, type Level, type Point } from '../world.ts'
import type { createGrid } from './grid.ts'
import { actionFrame, choosePower, noTarget, powerCycle, pursuitRange, recordRelease, retreating, searchPowers, windingUp, type PowerCycle } from './powers.ts'
import { blockedLanding, landingSearch, retreatAxis, withinPost, type ActionRange, type ActionRoute, type Landing, type PostBounds, type navigation } from './navigation.ts'
import type { SettlementUnit } from '../content/creatures.ts'
import type { Power } from '../content/units.ts'
import { standingRecruitAt } from '../content/buildings.ts'
import { supportingTower } from './support.ts'

export const turns = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3, 1.47, -1.47].map(angle => [Math.cos(angle), Math.sin(angle)])

export { reserveTicks } from '../content/buildings.ts'

type ClearOfEnemies = (x: number, y: number, size: number, self: GuardSnapshot) => boolean

type GuardState = { -readonly [Key in keyof GuardSnapshot]: GuardSnapshot[Key] }

function guardState({ x, y, creature, reserveFor }: GuardHome, spawnedAt: number): GuardState {
  const hp = reserveFor === undefined || spawnedAt > 0 ? creature.body.maxHp : 0
  return { x, y, hp, spawnedAt, facing: Math.PI / 2, runPhase: -1, attackTick: -1, idleTicks: 0 }
}

export function createGuards(level: Level, hp: readonly number[], grid: ReturnType<typeof createGrid>, clearOfEnemies: ClearOfEnemies) {
  const race = level.race ?? 'humans'
  const guards = level.guards.map(home => guardState(home, 0))
  const locked = new Int32Array(guards.length).fill(noTarget)
  const backing = new Uint8Array(guards.length)
  const mixedPowers = new Map<number, PowerCycle>()
  const patrolEnds = new Uint8Array(guards.length)
  const landings: ({ target: number, choice: Landing } | undefined)[] = guards.map(() => undefined)
  const reserves = new Map<number, { index: number, door: Point }>()
  const duration = level.guards.map(() => 0)
  const ready = level.guards.map(() => 0)
  for (const [index, { creature, reserveFor }] of level.guards.entries()) {
    if ('id' in creature && creature.powers.length > 1) mixedPowers.set(index, powerCycle(creature.powers))
    if (reserveFor === undefined) continue
    const tower = level.towers[reserveFor]
    const production = tower && towerSpec(race, tower).recruit
    if (!tower || !production || reserves.has(reserveFor)) {
      throw new RangeError(`Guard ${index} needs a dedicated production site at tower ${reserveFor}`)
    }
    duration[index] = ready[index] = production.ticks
    reserves.set(reserveFor, { index, door: recruitDoor(race, tower, creature.body.radius) })
  }
  let maxRecoveryBonus = 0
  for (const [index, tower] of level.towers.entries()) {
    const spec = towerSpec(race, tower)
    if (spec.support?.kind === 'recovery') maxRecoveryBonus = Math.max(maxRecoveryBonus, spec.support.ticks)
    if (standingRecruitAt(spec, level.number, race) !== undefined && !reserves.has(index)) {
      throw new RangeError(`${spec.name} ${index} lacks a reserve guard`)
    }
  }

  function deploy(tick: number, units: Float32Array) {
    for (const [tower, { index, door }] of reserves) {
      const g = guards[index]
      if (g.hp || tick < ready[index] || !hp[level.buildings.length + tower]) continue
      const home = level.guards[index]
      const size = home.creature.body.radius
      if (!clearOfEnemies(door.x, door.y, size, g) || grid.blocker(units, door.x, door.y, -1, size) >= 0) continue
      // The horde holds a reference to this slot in its list of objectives.
      Object.assign(g, guardState(home, tick), door)
      delete g.airborne
      locked[index] = noTarget
      backing[index] = 0
      landings[index] = undefined
    }
  }

  function fallen(index: number, tick: number) {
    const g = guards[index]
    g.attackTick = g.runPhase = -1
    const cycle = mixedPowers.get(index)
    if (cycle) {
      cycle.index = 0
      cycle.readyAt.fill(0)
      cycle.actions.fill(noTarget)
      cycle.pursuits.fill(noTarget)
      cycle.searched = false
      cycle.landingSearch = landingSearch()
    }
    landings[index] = undefined
    ready[index] = tick + duration[index]
  }

  function training(tick: number): number[] {
    return guards.map((g, i) => {
      const { reserveFor } = level.guards[i]
      return g.hp || reserveFor === undefined || !hp[level.buildings.length + reserveFor] ? 0
        : tick >= ready[i] ? -1 : ready[i] - tick
    })
  }

  return { guards, locked, backing, landings, mixedPowers, patrolEnds, maxRecoveryBonus, deploy, fallen, training }
}

export type AllyFilter = (x: number, y: number, size: number, hurt: boolean) => boolean

export type GuardActions = {
  ground: (x: number, y: number, size: number) => boolean
  clear: (x: number, y: number, size: number, self: GuardSnapshot, flying: boolean) => boolean
  visible: (from: Point, x: number, y: number) => boolean
  track: (offset: number) => number
  handle: (offset: number) => number
  troopRadius: (offset: number) => number
  ally: (index: number, x: number, y: number, accept?: AllyFilter) => number
  point: (target: number) => Point | undefined
  size: (target: number) => number
  wounded: (target: number) => boolean
  approach: (x: number, y: number, goal: Point, size: number, range: ActionRange | undefined) => Point | undefined
  reachable: (x: number, y: number, goal: Point, size: number, route: ActionRoute) => Point | undefined
  flightLanding: ReturnType<typeof navigation>['flightLanding']
  dryLanding: ReturnType<typeof navigation>['dryLanding']
  pace: (x: number, y: number) => number
  apply: (index: number, power: Power, target: number, goal: Point | undefined) => void
}

export function advanceGuards(
  level: Level, hp: readonly number[], state: ReturnType<typeof createGuards>, specs: readonly SettlementUnit[],
  units: Float32Array, grid: ReturnType<typeof createGrid>, actions: GuardActions, tick: number,
): void {
  const { guards, locked, backing, landings, mixedPowers, patrolEnds, maxRecoveryBonus } = state
  const { ground, clear, visible, track, handle, troopRadius, ally, point, size, wounded, approach, reachable, pace, flightLanding, dryLanding, apply } = actions

  function nearestEnemy(
    k: number, power: Power, accept?: (offset: number, gap: number, visible: boolean) => boolean, candidates?: readonly number[],
  ): number {
    const g = guards[k], home = level.guards[k], { behavior, body } = specs[k]
    const legacy = !('id' in home.creature)
    let best = Infinity, offset = -1, seen = false
    const extended = power.shape === 'arrow' ? power.trigger + body.radius + Math.hypot(g.x - home.x, g.y - home.y) : 0
    for (const i of candidates ?? grid.within(units, home.x, home.y, Math.max(behavior.aggro, extended), legacy ? undefined : 'body')) {
      const dx = units[i] - g.x, dy = units[i + 1] - g.y
      const targetRadius = troopRadius(i)
      const gap = Math.sqrt(dx * dx + dy * dy) - targetRadius
      if ((legacy || seen) && gap >= best) continue
      const hasSight = visible(g, units[i], units[i + 1])
      if ((legacy || seen) && !hasSight) continue
      if (!hasSight && gap >= best) continue
      if ((extended || candidates) && (units[i] - home.x) ** 2 + (units[i + 1] - home.y) ** 2 > (behavior.aggro + targetRadius) ** 2
        && (!extended || gap > power.trigger + body.radius || !hasSight)) continue
      if (accept && !accept(i, gap - body.radius, hasSight)) continue
      offset = i
      best = gap
      seen = hasSight
    }
    return offset < 0 ? noTarget : track(offset)
  }

  function advanceMixed(k: number, cycle: PowerCycle, post: PostBounds): boolean {
    const g = guards[k], home = level.guards[k]
    const { body, behavior, movement, powers } = specs[k]
    const current = powers[cycle.index], target = locked[k], frame = g.attackTick
    const canAim = (power: Power, goal: Point, target: number, backing: boolean) => {
      const gap = Math.hypot(goal.x - g.x, goal.y - g.y) - size(target) - body.radius
      return gap <= power.trigger && !retreating(power, gap, backing) && visible(g, goal.x, goal.y)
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

    const bonus = supportingTower(level, hp, 'recovery', g)?.effect.ticks ?? 0
    const search = searchPowers(cycle, k + tick - 1, current, frame)
    let enemies: readonly number[] | undefined
    const nearbyEnemies = () => {
      if (enemies) return enemies
      let range = behavior.aggro
      const extra = body.radius + Math.hypot(g.x - home.x, g.y - home.y)
      for (const power of powers) if (power.shape === 'arrow') range = Math.max(range, power.trigger + extra)
      return enemies = grid.within(units, home.x, home.y, range, 'body')
    }
    const valid = (power: Power, target: number) => !!point(target) && (power.shape !== 'heal' || wounded(target))
    const canStart = (power: Power, index: number, candidate: number) => {
      const goal = point(candidate)
      return !g.airborne && !!goal && (power.shape !== 'heal' || wounded(candidate))
        && canAim(power, goal, candidate, cycle.index === index && !!backing[k] && candidate === target)
    }
    const canReach = (power: Power, x: number, y: number, size: number, retreat: boolean) => {
      const range = pursuitRange(power, size + body.radius, power.trigger, Math.hypot(x - g.x, y - g.y), retreat)
      if (Math.hypot(x - home.x, y - home.y) > behavior.leash + range.max) return false
      return movement.kind === 'flight' || !!reachable(g.x, g.y, { x, y }, body.radius, { range, post })
    }
    const choice = choosePower(cycle, powers, tick, bonus, search, (power, index) => {
      if (g.airborne) return noTarget
      if (power.shape === 'heal') {
        return ally(k, g.x, g.y, (x, y, size, hurt) => hurt && Math.hypot(x - g.x, y - g.y) - size - body.radius <= power.trigger
          && visible(g, x, y))
      }
      const retreat = cycle.index === index && !!backing[k]
      return nearestEnemy(k, power, (i, gap, sight) => sight && gap <= power.trigger
        && !retreating(power, gap, retreat && handle(i) === target), nearbyEnemies())
    }, (power, index) => power.shape === 'heal'
      ? ally(k, g.x, g.y, (x, y, size, hurt) => hurt && canReach(power, x, y, size, false))
      : nearestEnemy(k, power, i => canReach(power, units[i], units[i + 1], troopRadius(i),
        cycle.index === index && !!backing[k] && handle(i) === target), nearbyEnemies()), valid, canStart)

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
      g.idleTicks = 0
      g.runPhase = -1
      g.attackTick = 0
      backing[k] = 0
      if (actionFrame(power) === 0) release(power, choice.target, goal)
      return true
    }
    const goal = g.attackTick >= 0 && point(choice.target)
    if (goal && g.attackTick + 1 < power.ticks && canAim(power, goal, choice.target, false)) {
      g.attackTick++
      return true
    }
    g.attackTick = -1
    return false
  }

  for (let k = 0; k < guards.length; k++) {
    const g = guards[k]
    if (!g.hp) continue
    const home = level.guards[k]
    const legacy = !('id' in home.creature)
    const { body, behavior, appearance, movement, powers } = specs[k]
    const flying = movement.kind === 'flight'
    const mixed = powers.length > 1 ? mixedPowers.get(k)! : undefined
    const edge = body.radius + 2 * radius
    const right = level.width / 2 - edge
    const top = Math.max(edge, (appearance.height + 16 - keepOverhang) / projection) - level.height / 2
    const bottom = level.height / 2 - edge
    const post = { home, leash: behavior.leash, right, top, bottom }
    if (mixed && advanceMixed(k, mixed, post)) continue
    const power = powers[mixed?.index ?? 0]
    if (g.attackTick >= 0) {
      g.attackTick++
      if (g.attackTick === actionFrame(power)) {
        const goal = point(locked[k])
        const gap = goal ? Math.hypot(goal.x - g.x, goal.y - g.y) - size(locked[k]) - body.radius : Infinity
        if (power.shape === 'forwardCircle' || (goal && gap <= power.trigger && !retreating(power, gap, false)
          && visible(g, goal.x, goal.y))) {
          apply(k, power, locked[k], goal)
        }
        if (!g.hp) continue
      }
      if (g.attackTick < power.ticks - maxRecoveryBonus) continue
      if (g.attackTick < power.ticks) {
        const boost = power.shape === 'heal' ? undefined : supportingTower(level, hp, 'recovery', g)
        if (!boost || g.attackTick < Math.max(actionFrame(power) + 1, power.ticks - boost.effect.ticks)) continue
      }
      g.attackTick = -1
    }

    const target = mixed ? locked[k] : power.shape === 'heal' ? ally(k, g.x, g.y) : nearestEnemy(k, power)
    const goal = point(target)
    if (!mixed && g.airborne && !goal) landings[k] = undefined
    let destination: Point = goal ?? home
    if (!goal && home.patrol) {
      const current = home.patrol[patrolEnds[k]]
      if (Math.hypot(current.x - g.x, current.y - g.y) < .01 && g.idleTicks >= 18) patrolEnds[k] ^= 1
      destination = home.patrol[patrolEnds[k]]
    }
    const canLand = (x: number, y: number) => withinPost(post, g, x, y)
      && clear(x, y, body.radius, g, true) && grid.blocker(units, x, y, -1, body.radius) < 0
    const previous = landings[k]
    let landing: Point | undefined
    if (mixed && g.airborne && !goal) {
      const choice = dryLanding(g.x, g.y, home, body.radius, tick, mixed.landingSearch, previous?.choice, canLand)
      landings[k] = choice && { target: noTarget, choice }
      landing = choice?.point
      if (landing) destination = landing
    }
    let tx = destination.x - g.x, ty = destination.y - g.y
    let distance = Math.hypot(tx, ty)
    const phase = g.runPhase
    g.runPhase = -1
    g.idleTicks++
    if (mixed && !goal) {
      if (g.airborne && !landing) continue
      if (!g.airborne && landings[k]?.target === noTarget) {
        if (!ground(destination.x, destination.y, body.radius) || !canLand(destination.x, destination.y)) continue
        landings[k] = undefined
      }
    }
    if (!distance && !landing) continue
    const contact = goal ? body.radius + size(target) : 0
    const gap = goal ? distance - contact : Infinity
    const retreat = !g.airborne && retreating(power, gap, !!backing[k])
    backing[k] = Number(retreat)
    if (goal && !g.airborne && !retreat && gap <= power.trigger && visible(g, goal.x, goal.y)) {
      if (mixed || (power.shape === 'heal' && !wounded(target))) continue
      g.facing = Math.atan2(ty, tx)
      g.idleTicks = 0
      g.attackTick = 0
      locked[k] = target
      continue
    }

    const band = { min: contact + (power.shape === 'arrow' ? power.minRange : 0), max: contact + power.trigger }
    if (goal && g.airborne) {
      const choice = flightLanding(g.x, g.y, goal, band, body.radius, tick, previous?.target === target ? previous.choice : undefined,
        canLand, mixed?.landingSearch)
      landings[k] = choice && (choice === previous?.choice ? previous : { target, choice })
      landing = choice?.point
    }
    let waypoint = landing
    if (mixed && goal && !flying) {
      const range = pursuitRange(power, contact, power.trigger, distance, retreat)
      waypoint = reachable(g.x, g.y, goal, body.radius, { range, post })
      if (!waypoint) continue
    } else if (!legacy && !flying && !retreat) {
      waypoint = approach(g.x, g.y, destination, body.radius, goal ? band : undefined)
      if (!waypoint) continue
    }
    if (waypoint) {
      tx = waypoint.x - g.x
      ty = waypoint.y - g.y
      distance = Math.hypot(tx, ty)
      if (!distance) {
        if (landing) {
          g.airborne = false
          if (goal || !mixed) landings[k] = undefined
          if (mixed) mixed.landingSearch = landingSearch()
        }
        continue
      }
    }
    const step = Math.min(retreat && power.shape === 'arrow' ? power.retreatSpeed : body.speed * (flying ? 1 : pace(g.x, g.y)), distance)
    const routedRetreat = retreat && mixed && !flying
    const direction = retreat && !routedRetreat ? -1 : 1
    const dx = tx * (step / distance) * direction, dy = ty * (step / distance) * direction
    if (retreat) g.facing = Math.atan2(goal!.y - g.y, goal!.x - g.x)
    for (const [cos, sin] of turns) {
      let x = g.x + dx * cos - dy * sin
      let y = g.y + dy * cos + dx * sin
      if (retreat) {
        x = retreatAxis(g.x, x, -right, right)
        y = retreatAxis(g.y, y, top, bottom)
        const towardX = routedRetreat ? goal!.x - g.x : tx, towardY = routedRetreat ? goal!.y - g.y : ty
        if ((x - g.x) * towardX + (y - g.y) * towardY > 0) continue
        if (Math.abs(x - g.x) + Math.abs(y - g.y) < step / 2) continue
      }
      if (!withinPost(post, g, x, y)) continue
      if (!clear(x, y, body.radius, g, flying) || grid.blocker(units, x, y, -1, body.radius) >= 0) continue
      if (!retreat) g.facing = Math.atan2(y - g.y, x - g.x)
      g.idleTicks = 0
      g.runPhase = (Math.max(phase, 0) + step) % 12
      if (flying) {
        const inFlight = g.airborne
        g.airborne = (!!landing && !(cos === 1 && step === distance)) || !ground(x, y, body.radius)
        if (!g.airborne) {
          if (goal || !mixed || !landing) landings[k] = undefined
          if (mixed && inFlight) mixed.landingSearch = landingSearch()
        }
      }
      g.x = x
      g.y = y
      break
    }
    if (mixed && landing && g.airborne && blockedLanding(mixed.landingSearch, previous?.choice.point, landing,
      Math.hypot(landing.x - g.x, landing.y - g.y), tick)) landings[k] = undefined
  }
}
