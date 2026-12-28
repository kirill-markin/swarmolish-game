import type { Faction } from '../content/creatures.ts'
import type { Power } from '../content/units.ts'
import { guardStrike, type Arrow, type Point } from '../world.ts'

export const noTarget = -1

export function actionFrame(power: Power): number {
  return power.impactTick - (power.shape === 'arrow' ? power.flightTicks : 0)
}

export function retreating(power: Power, gap: number, backing: boolean): boolean {
  return power.shape === 'arrow' && gap < (backing ? power.resumeRange : power.minRange)
}

type HitKind = 'melee' | 'arrow'
type Shot = Arrow & { faction: Faction, damage: number }

export function createPowers(
  alive: (target: number) => boolean,
  sizeOf: (target: number) => number,
  hit: (target: number, damage: number, kind: HitKind, x: number, y: number, flaming: boolean) => void,
  heal: (target: number, amount: number) => void,
  sweep: (owner: Faction, x: number, y: number, center: Point, range: number, damage: number, edge?: 'body') => void,
) {
  const flights = new Map<number, Shot[]>()

  function apply(
    owner: Faction, power: Power, x: number, y: number, facing: number, target: number,
    goal: Point | undefined, tick: number, flaming: boolean, edge?: 'body',
  ): void {
    if (power.shape === 'forwardCircle') {
      sweep(owner, x, y, guardStrike({ x, y, facing }, power), power.areaRadius, power.damage, edge)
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
      hit(target, power.damage, 'melee', toX, toY, false)
      return
    }

    const impact = tick + power.flightTicks
    const shot = { x, y, toX, toY, target, impact, flaming, flightTicks: power.flightTicks, faction: owner, damage: power.damage }
    const batch = flights.get(impact)
    if (batch) batch.push(shot)
    else flights.set(impact, [shot])
  }

  function land(tick: number): void {
    const batch = flights.get(tick)
    if (!batch) return
    for (const shot of batch) {
      if (alive(shot.target)) hit(shot.target, shot.damage, 'arrow', shot.toX, shot.toY, shot.flaming)
    }
    flights.delete(tick)
  }

  function snapshot(): Arrow[] {
    return [...flights.values()].sort((a, b) => a[0].impact - b[0].impact).flat()
  }

  return { apply, land, snapshot }
}
