import type { Faction } from '../content/creatures.ts'
import type { Attack, Movement, Power } from '../content/units.ts'
import { guardStrike, type Arrow, type Point } from '../world.ts'

export const noTarget = -1

export function actionFrame(power: Power): number {
  return power.impactTick - (power.shape === 'arrow' ? power.flightTicks : 0)
}

export function retreating(power: Power, gap: number, backing: boolean): boolean {
  return power.shape === 'arrow' && gap < (backing ? power.resumeRange : power.minRange)
}

export function strikesInFlight(movement: Movement): boolean {
  return movement.kind === 'flight' && !!movement.airStrike
}

export function reachesAir(power: Power, movement: Movement): boolean {
  return power.shape === 'arrow' || strikesInFlight(movement)
}

type Bow = Extract<Attack, { shape: 'arrow' }>
type Sweep = Extract<Attack, { shape: 'forwardCircle' }>
export type Shot = Arrow & { faction: Faction, attack: Bow, boosted: boolean, role: number | undefined }

export function createPowers(
  point: (target: number) => Point | undefined,
  sizeOf: (target: number) => number,
  elevationOf: (target: number) => number,
  hit: (target: number, attack: Attack, x: number, y: number, boosted: boolean, role: number | undefined, sourceX: number, sourceY: number) => void,
  impactArrow: (shot: Shot, contact: Point | undefined) => void,
  heal: (target: number, amount: number) => void,
  sweep: (owner: Faction, x: number, y: number, center: Point, attack: Sweep, boosted: boolean, edge: 'body' | undefined, role: number | undefined) => void,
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
    goal: Point | undefined, tick: number, flaming: boolean, boosted: boolean, edge?: 'body', role?: number,
  ): void {
    if (power.shape === 'forwardCircle') {
      sweep(owner, x, y, guardStrike({ x, y, facing }, power), power, boosted, edge, role)
      return
    }
    if (!goal || !point(target)) return
    if (power.shape === 'heal') {
      heal(target, power.amount)
      return
    }
    const { x: toX, y: toY } = contact(x, y, target, goal)
    if (power.shape === 'single') {
      hit(target, power, toX, toY, boosted, role, x, y)
      return
    }

    const impact = tick + power.flightTicks
    const elevation = elevationOf(target)
    const shot = { x, y, toX, toY, target, impact, flaming, flightTicks: power.flightTicks, faction: owner, attack: power, boosted, role,
      ...(elevation ? { elevation } : {}) }
    const batch = flights.get(impact)
    if (batch) batch.push(shot)
    else flights.set(impact, [shot])
  }

  function land(tick: number): void {
    const batch = flights.get(tick)
    if (!batch) return
    for (const shot of batch) {
      const goal = point(shot.target)
      impactArrow(shot, goal && contact(shot.x, shot.y, shot.target, goal))
    }
    flights.delete(tick)
  }

  function snapshot(): Arrow[] {
    return [...flights.values()].sort((a, b) => a[0].impact - b[0].impact).flatMap(batch => batch.map(shot => {
      const goal = point(shot.target)
      if (!goal) return shot
      const { x: toX, y: toY } = contact(shot.x, shot.y, shot.target, goal)
      return { ...shot, toX, toY, elevation: elevationOf(shot.target) || undefined }
    }))
  }

  return { apply, land, snapshot }
}
