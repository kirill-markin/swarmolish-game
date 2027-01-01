import type { SettlementUnit } from '../content/creatures.ts'
import type { Power } from '../content/units.ts'
import type { GuardSnapshot, Level, Point } from '../world.ts'
import type { District } from './civilians.ts'
import { noTarget, reachesAir } from './powers.ts'
import { combatRole, targetBonus } from './tactics.ts'

// A guard can lock on to one foreign post. Save the district offset rather than
// the order of the active districts, which changes whenever the camera moves.
export const foreignPost = 1 << 30
export type Opponent = Point & { index: number, spawnedAt: number }

export function opponent(address: Opponent | undefined, neighbors: readonly District[]) {
  if (!address) return
  const district = neighbors.find(d => d.x === address.x && d.y === address.y)
  if (!district) return
  const { index, spawnedAt } = address
  const guard = district.military.guards[index]
  if (!guard?.hp || guard.spawnedAt !== spawnedAt) return
  return { district, guard, index, spec: district.military.specs[index] }
}

// A larger navigation grid can overlap peaceful neighboring settlements.
export function invadingGuards(area: Pick<Level, 'width' | 'height'>, neighbors: readonly District[]) {
  const intruders: { district: District, index: number }[] = []
  for (const district of neighbors) {
    const { military, x, y } = district
    if (Math.abs(x) > (area.width + military.bounds.width) / 2 || Math.abs(y) > (area.height + military.bounds.height) / 2
      || !military.defenders) continue
    for (let index = 0; index < military.guards.length; index++) {
      const victim = military.guards[index]
      if (victim.hp && Math.abs(victim.x + x) <= area.width / 2 && Math.abs(victim.y + y) <= area.height / 2) {
        intruders.push({ district, index })
      }
    }
  }
  return intruders
}

export function skirmishTarget(
  neighbors: readonly District[], locks: Map<number, Opponent>, k: number, guard: GuardSnapshot, spec: SettlementUnit,
  power: Power, intruders: ReturnType<typeof invadingGuards> | undefined, engage: () => void, visible: (from: Point, x: number, y: number) => boolean,
): number {
  if (power.shape === 'heal' || power.profile === 'siege') return noTarget
  const reach = power.trigger + spec.body.radius
  const range = spec.art === 'legendary' ? reach : Math.max(spec.behavior.aggro, reach)
  const kind = combatRole(spec)
  const canAimUp = reachesAir(power, spec.movement)
  let best = Infinity, post = -1, foe: District | undefined
  for (const district of neighbors) {
    const { military, x, y } = district
    const dx = guard.x - x, dy = guard.y - y
    if (Math.abs(dx) > military.bounds.width / 2 + range || Math.abs(dy) > military.bounds.height / 2 + range) continue
    const defenders = military.defenders
    if (!defenders) continue
    for (const offset of defenders.grid.within(defenders.units, dx, dy, range, 'body')) {
      const index = offset / 2
      const victim = military.guards[index], rival = military.specs[index]
      if (!victim.hp || (victim.airborne && !canAimUp)) continue
      const tx = x + victim.x, ty = y + victim.y
      const gap = Math.hypot(tx - guard.x, ty - guard.y) - rival.body.radius
      const score = gap - targetBonus(kind, gap, rival, victim.hp)
      if (score >= best || !victim.airborne && (!visible(guard, tx, ty) || !military.visible(victim, dx, dy))) continue
      post = index
      foe = district
      best = score
    }
  }
  const key = foreignPost + k
  const last = locks.get(key)
  if (foe) {
    engage()
    foe.military.alert()
  } else if (intruders) {
    // Distant pursuit alone must not renew either alarm.
    for (const { district, index } of intruders) {
      const victim = district.military.guards[index]
      if (!victim.hp || (!canAimUp && victim.airborne)) continue
      const squared = (victim.x + district.x - guard.x) ** 2 + (victim.y + district.y - guard.y) ** 2
      if (squared >= best) continue
      best = squared
      post = index
      foe = district
    }
  }
  if (!foe) return noTarget
  const spawnedAt = foe.military.guards[post].spawnedAt
  if (last?.x !== foe.x || last.y !== foe.y || last.index !== post || last.spawnedAt !== spawnedAt) {
    locks.set(key, { x: foe.x, y: foe.y, index: post, spawnedAt })
  }
  return key
}
