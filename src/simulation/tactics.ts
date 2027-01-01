import { role } from '../content/combat-roles.ts'
import type { BattleUnit } from '../content/creatures.ts'
import type { Point } from '../world.ts'

export { role }

export const allyNotice = 150

export function combatRole(spec: Pick<BattleUnit, 'combatRole'>): number {
  return spec.combatRole ?? 0
}

export function targetBonus(kind: number, gap: number, foe: Pick<BattleUnit, 'combatRole' | 'body'>, hp: number): number {
  if (kind === role.hellhound && gap <= 96 && hp < foe.body.maxHp) return hp * 4 < foe.body.maxHp ? 68 : 36
  if (kind === role.maw && gap <= 48 && foe.body.radius <= 6) return 18
  if (gap > 120 || kind !== role.harpy && kind !== role.demolition) return 0
  const victim = combatRole(foe)
  if (victim === role.ram || victim === role.catapult) return 90
  if (kind === role.harpy && (victim === role.archer || victim === role.spinecaster || victim === role.medic)) return 65
  return 0
}

export function quickWindup(kind: number, running: boolean): number {
  return kind === role.archer && running ? 5 : 0
}

export function front(dx: number, dy: number, facing: number): number {
  return dx * Math.cos(facing) + dy * Math.sin(facing)
}

export function screens(x: number, y: number, px: number, py: number, cx: number, cy: number, facing: number, width: number): boolean {
  const dx = x - px, dy = y - py, ox = cx - px, oy = cy - py
  return dx * ox + dy * oy > 0 && Math.abs(dx * oy - dy * ox) <= Math.hypot(dx, dy) * width
    && (cx - x) ** 2 + (cy - y) ** 2 < dx * dx + dy * dy && front(x - cx, y - cy, facing) > 0
}

export function createConditions() {
  const stopped = new Map<number, number>()
  const marked = new Map<number, number>()
  const poisoned = new Map<number, number>()
  // Tornado and legacy saves store only the end tick. A Harpy also chooses a landing point.
  const lifted = new Map<number, number | (Point & { until: number })>()
  const dives = new Map<number, number>()
  const soaring = new Map<number, number>()
  const meals = new Map<number, { count: number, ready: number }>()
  const runs = new Map<number, Point & { tick: number }>()
  const remainders = new Map<number, number>()
  const timers = { remainders, stopped, marked, poisoned, lifted, dives, soaring, meals, runs }
  return {
    timers,
    stopped: (target: number, tick: number) => (stopped.get(target) ?? 0) > tick,
    movementTicks: (target: number, tick: number, ticks: number) =>
      Math.max(0, tick + ticks - Math.max(tick, stopped.get(target) ?? 0)),
    marked: (target: number, tick: number) => (marked.get(target) ?? 0) > tick,
    clear: (target: number) => {
      remainders.delete(target)
      stopped.delete(target)
      marked.delete(target)
      poisoned.delete(target)
      lifted.delete(target)
      dives.delete(target)
      soaring.delete(target)
      meals.delete(target)
      runs.delete(target)
    },
  }
}
