import { keepOverhang, projection, radius, recruitDoor, type GuardHome, type GuardSnapshot, type Level, type Point } from '../world.ts'
import type { createGrid } from './grid.ts'
import { outpostSpec, outposts } from '../content/buildings.ts'
import { actionFrame, noTarget, reachesAir, retreating, strikesInFlight } from './powers.ts'
import { retreatAxis, type ActionRange, type Landing, type navigation } from './navigation.ts'
import type { SettlementUnit } from '../content/creatures.ts'
import { combatRole, quickWindup, role } from './tactics.ts'

export const turns = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3, 1.47, -1.47].map(angle => [Math.cos(angle), Math.sin(angle)])

export const coincidentRetreatTurns = [...turns, [0, 1], [0, -1], ...turns.map(([cos, sin]) => [-cos, -sin])]

export { reserveTicks } from '../content/buildings.ts'
type ClearOfEnemies = (x: number, y: number, size: number, self: GuardSnapshot) => boolean

type GuardState = { -readonly [Key in keyof GuardSnapshot]: GuardSnapshot[Key] }

function guardState({ x, y, creature, reserveFor }: GuardHome, spawnedAt: number): GuardState {
  const hp = reserveFor === undefined || spawnedAt > 0 ? creature.body.maxHp : 0
  return { x, y, hp, spawnedAt, facing: Math.PI / 2, runPhase: -1, attackTick: -1, idleTicks: 0 }
}

export function barracksDoor({ x, y }: Point, size: number): Point {
  return recruitDoor({ x, y, kind: 'barracks', maxHp: outposts.barracks.maxHp }, size)
}

export function createGuards(level: Level, hp: readonly number[], grid: ReturnType<typeof createGrid>, clearOfEnemies: ClearOfEnemies) {
  const guards = level.guards.map(home => guardState(home, 0))
  const locked = new Int32Array(guards.length).fill(noTarget)
  const backing = new Uint8Array(guards.length)
  const patrolEnds = new Uint8Array(guards.length)
  const landings: ({ target: number, choice: Landing } | undefined)[] = guards.map(() => undefined)
  const reserves = new Map<number, { index: number, door: Point }>()
  const duration = level.guards.map(() => 0)
  const ready = level.guards.map(() => 0)
  for (const [index, { reserveFor }] of level.guards.entries()) {
    if (reserveFor === undefined) continue
    const tower = level.towers[reserveFor]
    const production = outpostSpec(tower?.kind).recruit
    if (!tower || !production || reserves.has(reserveFor)) {
      throw new RangeError(`Guard ${index} needs a dedicated production site at tower ${reserveFor}`)
    }
    duration[index] = ready[index] = production.ticks
    reserves.set(reserveFor, { index, door: recruitDoor(tower, level.guards[index].creature.body.radius) })
  }
  for (const [index, tower] of level.towers.entries()) {
    if (tower.kind === 'barracks' && !reserves.has(index)) throw new RangeError(`Barracks ${index} lacks a reserve guard`)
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
    delete g.airborne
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

  return { guards, locked, backing, landings, patrolEnds, deploy, fallen, training }
}

export type GuardActions = {
  ground: (x: number, y: number, size: number) => boolean
  clear: (x: number, y: number, size: number, self: GuardSnapshot, layer: 'ground' | 'air') => boolean
  land: (x: number, y: number, size: number, self: GuardSnapshot) => boolean
  visible: (from: Point, x: number, y: number) => boolean
  track: (offset: number) => number
  troopRadius: (offset: number) => number
  ally: (index: number, x: number, y: number) => number
  point: (target: number) => Point | undefined
  size: (target: number) => number
  airborne: (target: number) => boolean
  wounded: (target: number) => boolean
  approach: (x: number, y: number, goal: Point, size: number, range: ActionRange | undefined) => Point | undefined
  flightLanding: ReturnType<typeof navigation>['flightLanding']
  pace: (x: number, y: number) => number
  priority: (role: number, gap: number, offset: number) => number
  paceFor: (index: number) => number
  cue: (x: number, y: number) => void
  charge: (index: number, point: Point, tick: number) => void
  recoveringFaster: (index: number, point: Point, tick: number) => boolean
  apply: (index: number, target: number, goal: Point | undefined) => void
}

export function advanceGuards(
  level: Level, state: ReturnType<typeof createGuards>, specs: readonly SettlementUnit[],
  units: Float32Array, grid: ReturnType<typeof createGrid>, actions: GuardActions, tick: number,
): void {
  const { guards, locked, backing, landings, patrolEnds } = state
  const { ground, clear, land, visible, track, troopRadius, ally, point, size, airborne, wounded, approach,
    pace, flightLanding, priority, paceFor, cue, apply } = actions
  for (let k = 0; k < guards.length; k++) {
    const g = guards[k]
    if (!g.hp) continue
    const home = level.guards[k]
    const legacy = !('id' in home.creature)
    const { body, behavior, appearance, movement, powers: [power] } = specs[k]
    const flying = movement.kind === 'flight'
    const speedFactor = paceFor(k)
    if (!speedFactor) continue
    const kind = combatRole(specs[k])
    const airStrike = strikesInFlight(movement)
    const canAimUp = reachesAir(power, movement)
    const freeGround = (x: number, y: number) => land(x, y, body.radius, g) && grid.blocker(units, x, y, -1, body.radius) < 0
    const sees = (goal: Point, above: boolean) => (airStrike && g.airborne) || above || visible(g, goal.x, goal.y)
    if (g.attackTick >= 0) {
      g.attackTick++
      if (g.attackTick === actionFrame(power)) {
        const goal = point(locked[k])
        const gap = goal ? Math.hypot(goal.x - g.x, goal.y - g.y) - size(locked[k]) - body.radius : Infinity
        const above = goal && airborne(locked[k])
        if (power.shape === 'forwardCircle' || (goal && (!above || canAimUp) && gap <= power.trigger
          && !retreating(power, gap, false) && sees(goal, !!above))) {
          if (airStrike && goal) g.facing = Math.atan2(goal.y - g.y, goal.x - g.x)
          apply(k, locked[k], goal)
        }
        if (!g.hp) continue
      }
      if (airStrike && g.airborne && g.attackTick >= power.impactTick + 5 && freeGround(g.x, g.y)) g.airborne = false
      const recovery = Math.max(actionFrame(power) + 1, power.ticks - outposts.arsenal.support.ticks)
      if (g.attackTick < recovery) continue
      if (g.attackTick < power.ticks && !actions.recoveringFaster(k, g, tick)) continue
      g.attackTick = -1
    }

    let target = noTarget, bonus = 0
    if (power.shape === 'heal') {
      target = ally(k, g.x, g.y)
    } else {
      let best = Infinity, offset = -1, seen = false
      const prefers = kind === role.infantry || kind === role.jackal
      const extended = power.shape === 'arrow' ? power.trigger + body.radius + Math.hypot(g.x - home.x, g.y - home.y) : 0
      for (const i of grid.within(units, home.x, home.y, Math.max(behavior.aggro, extended), legacy ? undefined : 'body')) {
        const above = grid.inAir(i)
        if (above && !canAimUp) continue
        const dx = units[i] - g.x, dy = units[i + 1] - g.y
        const targetRadius = troopRadius(i)
        const gap = Math.sqrt(dx * dx + dy * dy) - targetRadius
        const preference = prefers ? priority(kind, gap, i) : 0
        const score = gap - preference
        if ((legacy || seen) && score >= best) continue
        const hasSight = (airStrike && g.airborne) || above || visible(g, units[i], units[i + 1])
        if ((legacy || seen) && !hasSight) continue
        if (!hasSight && score >= best) continue
        if (extended && (units[i] - home.x) ** 2 + (units[i + 1] - home.y) ** 2 > (behavior.aggro + targetRadius) ** 2
          && (gap > power.trigger + body.radius || !hasSight)) continue
        offset = i
        best = score
        bonus = preference
        seen = hasSight
      }
      if (offset >= 0) target = track(offset)
    }

    const goal = point(target)
    if (g.airborne && !goal) landings[k] = undefined
    let destination: Point = goal ?? home
    if (!goal && home.patrol) {
      const current = home.patrol[patrolEnds[k]]
      if (Math.hypot(current.x - g.x, current.y - g.y) < .01 && g.idleTicks >= 18) patrolEnds[k] ^= 1
      destination = home.patrol[patrolEnds[k]]
    }
    let tx = destination.x - g.x, ty = destination.y - g.y
    let distance = Math.hypot(tx, ty)
    const phase = g.runPhase
    g.runPhase = -1
    g.idleTicks++
    if (airStrike && goal && !g.airborne && clear(g.x, g.y, body.radius, g, 'air')
      && grid.blocker(units, g.x, g.y, -1, body.radius, 'air') < 0) g.airborne = true
    const contact = goal ? body.radius + size(target) : 0
    const gap = goal ? distance - contact : Infinity
    const retreat = !g.airborne && retreating(power, gap, !!backing[k])
    backing[k] = Number(retreat)
    if (goal && (airStrike || !g.airborne) && !retreat && gap <= power.trigger && sees(goal, airborne(target))) {
      if (power.shape === 'heal' && !wounded(target)) continue
      g.facing = Math.atan2(ty, tx)
      g.idleTicks = 0
      g.attackTick = Math.min(actionFrame(power) - 1, quickWindup(kind, gap, phase >= 0))
      if (g.attackTick || bonus) cue(g.x, g.y)
      locked[k] = target
      if (power.shape !== 'heal') actions.charge(k, g, tick)
      continue
    }
    const coincidentRetreat = retreat && !distance
    if (coincidentRetreat) tx = distance = 1
    if (!distance && !g.airborne) continue
    const edge = body.radius + 2 * radius
    const right = level.width / 2 - edge
    const top = Math.max(edge, (appearance.height + 16 - keepOverhang) / projection) - level.height / 2
    const bottom = level.height / 2 - edge
    const currentStray = Math.hypot(g.x - home.x, g.y - home.y)
    const withinPost = (x: number, y: number): boolean => {
      if (Math.abs(x) > right || y < top || y > bottom) return false
      const stray = Math.hypot(x - home.x, y - home.y)
      return stray <= behavior.leash || stray < currentStray
    }
    const band = { min: contact + (power.shape === 'arrow' ? power.minRange : 0), max: contact + power.trigger }
    let landing: Point | undefined
    if (goal && g.airborne && !airStrike) {
      const previous = landings[k]
      const choice = flightLanding(g.x, g.y, goal, band, body.radius, tick, previous?.target === target ? previous.choice : undefined,
        (x, y) => withinPost(x, y) && freeGround(x, y))
      landings[k] = choice && (choice === previous?.choice ? previous : { target, choice })
      landing = choice?.point
    }
    let waypoint = landing
    if (!legacy && !flying && !retreat) {
      waypoint = approach(g.x, g.y, destination, body.radius, goal ? band : undefined)
      if (!waypoint) continue
    }
    if (waypoint) {
      tx = waypoint.x - g.x
      ty = waypoint.y - g.y
      distance = Math.hypot(tx, ty)
    }
    if (!distance) {
      if (g.airborne && freeGround(g.x, g.y)) {
        g.airborne = false
        landings[k] = undefined
      }
      continue
    }
    const speed = (retreat && power.shape === 'arrow' ? power.retreatSpeed : body.speed * (flying ? 1 : pace(g.x, g.y))) * speedFactor
    const step = coincidentRetreat ? speed : Math.min(speed, distance)
    const direction = retreat ? -1 : 1
    const dx = tx * (step / distance) * direction, dy = ty * (step / distance) * direction
    if (retreat) g.facing = Math.atan2(ty, tx)
    for (const [cos, sin] of coincidentRetreat ? coincidentRetreatTurns : turns) {
      let x = g.x + dx * cos - dy * sin
      let y = g.y + dy * cos + dx * sin
      if (retreat) {
        x = retreatAxis(g.x, x, -right, right)
        y = retreatAxis(g.y, y, top, bottom)
        if (!coincidentRetreat && (x - g.x) * tx + (y - g.y) * ty > 0) continue
        if (Math.abs(x - g.x) + Math.abs(y - g.y) < step / 2) continue
      }
      if (!withinPost(x, y)) continue
      const above = flying && ((airStrike && !!goal) || !ground(x, y, body.radius)
        || (!!g.airborne && ((!!landing && !(cos === 1 && step === distance)) || !freeGround(x, y))))
      const layer = above ? 'air' : 'ground'
      if (grid.blocker(units, x, y, -1, body.radius, above ? 'air' : undefined) >= 0
        || !(flying && !above && g.airborne ? freeGround(x, y) : clear(x, y, body.radius, g, layer))) continue
      if (coincidentRetreat) g.facing = Math.atan2(g.y - y, g.x - x)
      else if (!retreat) g.facing = Math.atan2(y - g.y, x - g.x)
      g.idleTicks = 0
      g.runPhase = (Math.max(phase, 0) + step) % 12
      if (flying) {
        g.airborne = above
        if (!g.airborne) landings[k] = undefined
      }
      g.x = x
      g.y = y
      break
    }
  }
}
