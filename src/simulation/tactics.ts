import { unit } from '../content/units.ts'
import type { BattleUnit } from '../content/creatures.ts'

export const role = {
  infantry: unit.infantry, archer: unit.archer, peasant: unit.worker,
  warden: unit.infantryVeteran, longbow: unit.archerVeteran, pavise: unit.infantryElite,
  arbalist: unit.archerElite, lancer: unit.fast, bell: unit.legendary,
  cinderblade: 16 + unit.infantry, ashbow: 16 + unit.archer, mauler: 16 + unit.infantryVeteran,
  spinecaster: 16 + unit.archerVeteran, breaker: 16 + unit.infantryElite,
  spitter: 16 + unit.archerElite, jackal: 16 + unit.fast, maw: 16 + unit.legendary,
} as const

export function combatRole({ race, id }: BattleUnit): number {
  return race === 'humans' ? id : 16 + id
}

export function targetBonus(kind: number, gap: number, attacking: boolean, hp: number, maxHp: number): number {
  if (kind === role.infantry && gap <= 30 && attacking) return 22
  if (kind === role.jackal && gap <= 72 && hp * 2 <= maxHp) return 36
  return 0
}

export function quickWindup(kind: number, gap: number, running: boolean): number {
  if (kind === role.archer && running) return 5
  if (kind === role.longbow && gap <= 72) return 5
  if (kind === role.lancer && gap >= 7) return 5
  return 0
}

export function front(dx: number, dy: number, facing: number): number {
  return dx * Math.cos(facing) + dy * Math.sin(facing)
}

export function inLane(dx: number, dy: number, ox: number, oy: number, width: number): boolean {
  const length = Math.hypot(dx, dy)
  const along = dx * ox + dy * oy
  return along > 0 && Math.abs(dx * oy - dy * ox) <= length * width
}

export function screens(x: number, y: number, px: number, py: number, cx: number, cy: number): boolean {
  const dx = x - px, dy = y - py
  return inLane(dx, dy, cx - px, cy - py, 7) && (cx - x) ** 2 + (cy - y) ** 2 < dx * dx + dy * dy
}

export const slowedSpeed = .55

export function createConditions() {
  const stopped = new Map<number, number>()
  const slowed = new Map<number, number>()
  const marked = new Map<number, number>()

  return {
    stop: (target: number, tick: number) => stopped.set(target, tick + 9),
    slow: (target: number, tick: number) => slowed.set(target, tick + 18),
    mark: (target: number, tick: number) => marked.set(target, tick + 36),
    stopped: (target: number, tick: number) => (stopped.get(target) ?? 0) > tick,
    slowed: (target: number, tick: number) => (slowed.get(target) ?? 0) > tick,
    movementTicks: (target: number, tick: number, ticks: number) => {
      const end = tick + ticks
      const start = Math.min(end, Math.max(tick, stopped.get(target) ?? 0))
      const slowTicks = Math.max(0, Math.min(end, slowed.get(target) ?? 0) - start)
      return end - start - slowTicks * (1 - slowedSpeed)
    },
    marked: (target: number, tick: number) => (marked.get(target) ?? 0) > tick,
    clear: (target: number) => {
      stopped.delete(target)
      slowed.delete(target)
      marked.delete(target)
    },
  }
}
