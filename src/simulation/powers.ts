import { role as roles } from '../content/combat-roles.ts'
import type { Faction } from '../content/creatures.ts'
import { actionFrame } from '../content/battle-rules.ts'
import type { Attack, Movement, Power, PowerList } from '../content/units.ts'
import { landingSearch, type ActionRange } from './navigation.ts'
import { guardStrike } from '../world-core.ts'
import type { Arrow, Point, PowerImpact } from '../world.ts'

export const noTarget = -1
// Keep wall IDs stable as new guard slots appear during a siege.
export const wallBase = 1 << 29

export { actionFrame }

export function powerCycle(powers: PowerList) {
  return {
    index: 0, readyAt: new Float64Array(powers.length), searched: false,
    actions: new Int32Array(powers.length).fill(noTarget), pursuits: new Int32Array(powers.length).fill(noTarget),
    takeoff: undefined as Point | undefined, landingSearch: landingSearch(),
  }
}

export type PowerCycle = ReturnType<typeof powerCycle>

// Landing passes reference the terrain's route caches. Rebuild them on demand.
export function saveCycles(cycles: ReadonlyMap<number, PowerCycle>): Map<number, PowerCycle> {
  const saved = new Map<number, PowerCycle>()
  for (const [key, cycle] of cycles) {
    saved.set(key, { ...cycle, readyAt: cycle.readyAt.slice(), actions: cycle.actions.slice(), pursuits: cycle.pursuits.slice(),
      landingSearch: { ...cycle.landingSearch, pass: undefined } })
  }
  return saved
}

export function recordRelease(cycle: PowerCycle, power: Power, tick: number): void {
  cycle.readyAt[cycle.index] = tick - actionFrame(power) + power.ticks
}

export function windingUp(power: Power, frame: number): boolean {
  return frame >= 0 && frame < actionFrame(power)
}

export function searchPowers(cycle: PowerCycle, phase: number, power: Power, frame: number): boolean {
  // A cancelled or released windup can change which power takes priority immediately.
  return !cycle.searched || phase % 4 === 0 || (frame >= 0 && frame <= actionFrame(power))
}

export function choosePower(
  cycle: PowerCycle, powers: PowerList, tick: number,
  search: boolean, inRange: (power: Power, index: number) => number, pursue: (power: Power, index: number) => number,
  valid: (power: Power, target: number) => boolean, canStart: (power: Power, index: number, target: number) => boolean,
): { index: number, target: number, start: boolean } {
  cycle.searched = true
  for (let index = 0; index < powers.length; index++) {
    const power = powers[index]
    if (tick < cycle.readyAt[index]) continue
    let target = cycle.actions[index]
    if (search) target = cycle.actions[index] = inRange(power, index)
    else if (!canStart(power, index, target)) {
      target = cycle.pursuits[index]
      if (!canStart(power, index, target)) continue
    }
    if (target === noTarget) continue
    cycle.pursuits[index] = target
    return { index, target, start: true }
  }
  let waiting: { index: number, target: number, start: false } | undefined
  for (let index = 0; index < powers.length; index++) {
    const power = powers[index]
    const target = search ? cycle.pursuits[index] = pursue(power, index) : cycle.pursuits[index]
    if (target === noTarget || !valid(power, target)) continue
    if (tick >= cycle.readyAt[index]) return { index, target, start: false }
    waiting ??= { index, target, start: false }
  }
  return waiting ?? { index: 0, target: noTarget, start: false }
}

export function retreating(power: Power, gap: number, backing: boolean): boolean {
  return power.shape === 'arrow' && gap < (backing ? power.resumeRange : power.minRange)
}

export function pursuitRange(power: Power, contact: number, reach: number, distance: number, backing: boolean): ActionRange {
  const minimum = power.shape === 'arrow'
    ? retreating(power, distance - contact, backing) ? power.resumeRange : power.minRange
    : 0
  return { min: contact + minimum, max: contact + reach }
}

export function strikesInFlight(movement: Movement): boolean {
  return movement.kind === 'flight' && !!movement.airStrike
}

export function reachesAir(power: Power, movement: Movement): boolean {
  return power.shape === 'arrow' ? power.profile !== 'siege' : power.shape !== 'heal' && strikesInFlight(movement)
}

type Bow = Extract<Attack, { shape: 'arrow' }>

export function boundFlightBowStep(bow: Bow, gap: number, reach: number, step: number): number {
  const next = gap - step
  // Aim inside the band so rounding the troop's position does not strand it on an edge.
  if (step < 0 && next >= reach) return gap - (bow.resumeRange + reach) / 2
  if (step > 0 && next <= bow.minRange) return gap - (bow.minRange + reach) / 2
  return step
}

type Sweep = Extract<Attack, { shape: 'forwardCircle' }>
export type Shot = Arrow & { faction: Faction, attack: Bow, role: number | undefined, nativeAttack?: boolean, targetBirth?: number }

export function createPowers(
  point: (target: number) => Point | undefined,
  sizeOf: (target: number) => number,
  elevationOf: (target: number) => number,
  hit: (target: number, attack: Attack, x: number, y: number, role: number | undefined, sourceX: number, sourceY: number) => void,
  impactArrow: (shot: Shot, contact: Point | undefined) => void,
  reserveBirth: (target: number) => number | undefined,
  heal: (target: number, amount: number) => void,
  sweep: (owner: Faction, x: number, y: number, center: Point, attack: Sweep, edge: 'body' | undefined, role: number | undefined) => void,
  native: (role: number | undefined, x: number, y: number) => boolean,
) {
  const flights = new Map<number, Shot[]>()

  function contact(x: number, y: number, target: number, goal: Point) {
    const dx = goal.x - x, dy = goal.y - y
    const distance = Math.hypot(dx, dy)
    const edgeRatio = distance ? Math.max(0, 1 - sizeOf(target) / distance) : 0
    return { x: x + dx * edgeRatio, y: y + dy * edgeRatio }
  }

  function apply(
    owner: Faction, power: Power, x: number, y: number, facing: number, target: number,
    goal: Point | undefined, tick: number, flaming: boolean, sourceElevation: number,
    edge?: 'body', role?: number, recordImpact?: (impact: PowerImpact) => void,
  ): void {
    if (power.shape === 'forwardCircle') {
      const center = guardStrike({ x, y, facing }, power)
      recordImpact?.({ ...center, kind: power.shape, tick, faction: owner, feetY: y, radius: power.areaRadius,
        upfield: Math.sin(facing) < 0 })
      sweep(owner, x, y, center, power, edge, role)
      return
    }
    if (!goal || !point(target)) return
    if (power.shape === 'heal') {
      heal(target, power.amount)
      return
    }
    const { x: toX, y: toY } = contact(x, y, target, goal)
    if (power.shape === 'single') {
      hit(target, power, toX, toY, role, x, y)
      return
    }

    const impact = tick + power.flightTicks
    const elevation = elevationOf(target)
    const shot: Shot = { x, y, toX, toY, target, impact, flaming, flightTicks: power.flightTicks, faction: owner, attack: power, role, nativeAttack: native(role, x, y),
      projectile: role === roles.spinecaster ? 'spine' : role === roles.catapult ? 'boulder' : undefined,
      ...(sourceElevation ? { sourceElevation } : {}), ...(elevation ? { elevation } : {}) }
    const birth = reserveBirth(target)
    if (birth !== undefined) shot.targetBirth = birth
    const batch = flights.get(impact)
    if (batch) batch.push(shot)
    else flights.set(impact, [shot])
  }

  function land(tick: number): void {
    const batch = flights.get(tick)
    if (!batch) return
    for (const shot of batch) {
      const goal = shot.targetBirth === undefined || reserveBirth(shot.target) === shot.targetBirth ? point(shot.target) : undefined
      impactArrow(shot, goal && contact(shot.x, shot.y, shot.target, goal))
    }
    flights.delete(tick)
  }

  function aim(shot: Shot): Arrow {
    const { attack, role, targetBirth, nativeAttack, ...arrow } = shot
    const goal = targetBirth === undefined || reserveBirth(arrow.target) === targetBirth ? point(arrow.target) : undefined
    if (!goal) return arrow
    const { x: toX, y: toY } = contact(arrow.x, arrow.y, arrow.target, goal)
    return { ...arrow, toX, toY, elevation: elevationOf(arrow.target) || undefined }
  }

  function snapshot(): Arrow[] {
    return [...flights.values()].sort((a, b) => a[0].impact - b[0].impact).flatMap(batch => batch.map(aim))
  }

  return { apply, land, snapshot, flights, aim }
}
