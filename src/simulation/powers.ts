import type { Faction } from '../content/creatures.ts'
import { actionFrame } from '../content/battle-rules.ts'
import type { Power, PowerList } from '../content/units.ts'
import { landingSearch, type ActionRange } from './navigation.ts'
import { guardStrike } from '../world-core.ts'
import type { Arrow, Point, PowerImpact } from '../world.ts'

export const noTarget = -1

export { actionFrame }

export function powerCycle(powers: PowerList) {
  return {
    index: 0, readyAt: new Float64Array(powers.length), searched: false,
    actions: new Int32Array(powers.length).fill(noTarget), pursuits: new Int32Array(powers.length).fill(noTarget),
    takeoff: undefined as Point | undefined, landingSearch: landingSearch(),
  }
}

export type PowerCycle = ReturnType<typeof powerCycle>

function readyFor(cycle: PowerCycle, index: number, power: Power, tick: number, recoveryBonus: number): boolean {
  const bonus = power.shape === 'heal' ? 0 : Math.min(recoveryBonus, power.ticks - actionFrame(power) - 1)
  return tick >= cycle.readyAt[index] - bonus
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
  cycle: PowerCycle, powers: PowerList, tick: number, recoveryBonus: number,
  search: boolean, inRange: (power: Power, index: number) => number, pursue: (power: Power, index: number) => number,
  valid: (power: Power, target: number) => boolean, canStart: (power: Power, index: number, target: number) => boolean,
): { index: number, target: number, start: boolean } {
  cycle.searched = true
  for (let index = 0; index < powers.length; index++) {
    const power = powers[index]
    if (!readyFor(cycle, index, power, tick, recoveryBonus)) continue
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
    if (readyFor(cycle, index, power, tick, recoveryBonus)) return { index, target, start: false }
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

type HitKind = 'melee' | 'arrow'
type Shot = Arrow & { faction: Faction, damage: number, targetBirth?: number }

export function createPowers(
  alive: (target: number) => boolean,
  sizeOf: (target: number) => number,
  reserveBirth: (target: number) => number | undefined,
  hit: (target: number, damage: number, kind: HitKind, x: number, y: number, flaming: boolean) => void,
  heal: (target: number, amount: number) => void,
  sweep: (owner: Faction, x: number, y: number, center: Point, range: number, damage: number, edge?: 'body') => void,
) {
  const flights = new Map<number, Shot[]>()

  function apply(
    owner: Faction, power: Power, x: number, y: number, facing: number, target: number,
    goal: Point | undefined, tick: number, flaming: boolean, edge?: 'body', recordImpact?: (impact: PowerImpact) => void,
  ): void {
    if (power.shape === 'forwardCircle') {
      const center = guardStrike({ x, y, facing }, power)
      recordImpact?.({ ...center, kind: power.shape, tick, faction: owner, feetY: y, radius: power.areaRadius, upfield: Math.sin(facing) < 0 })
      sweep(owner, x, y, center, power.areaRadius, power.damage, edge)
      return
    }
    if (!goal || !alive(target)) return
    if (power.shape === 'heal') {
      heal(target, power.amount)
      return
    }
    const dx = goal.x - x, dy = goal.y - y
    const distance = Math.hypot(dx, dy)
    const edgeRatio = distance ? Math.max(0, 1 - sizeOf(target) / distance) : 0
    const toX = x + dx * edgeRatio, toY = y + dy * edgeRatio
    if (power.shape === 'single') {
      recordImpact?.({ x: toX, y: toY, kind: power.shape, tick, faction: owner })
      hit(target, power.damage, 'melee', toX, toY, false)
      return
    }

    const impact = tick + power.flightTicks
    const shot: Shot = { x, y, toX, toY, target, impact, flaming, flightTicks: power.flightTicks, faction: owner, damage: power.damage }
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
      if (alive(shot.target) && (shot.targetBirth === undefined || shot.targetBirth === reserveBirth(shot.target))) {
        hit(shot.target, shot.damage, 'arrow', shot.toX, shot.toY, shot.flaming)
      }
    }
    flights.delete(tick)
  }

  function snapshot(): Arrow[] {
    return [...flights.values()].sort((a, b) => a[0].impact - b[0].impact).flat()
  }

  return { apply, land, snapshot }
}
