import type { SettlementUnit } from '../content/creatures.ts'
import type { Power } from '../content/units.ts'
import type { GuardSnapshot, Point } from '../world.ts'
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

export function skirmishTarget(
  neighbors: readonly District[], locks: Map<number, Opponent>, k: number, guard: GuardSnapshot, spec: SettlementUnit,
  power: Power, station: Point, engage: () => void, visible: (from: Point, x: number, y: number) => boolean,
): number {
  if (power.shape === 'heal' || power.profile === 'siege') return noTarget
  // Colossi normally cover the entire city. A border target must already be
  // in striking distance so it cannot lead the guardian outside the walls.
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
      if (gap > reach &&
        Math.hypot(tx - station.x, ty - station.y) > spec.behavior.aggro + rival.body.radius) continue
      const score = gap - targetBonus(kind, gap, rival, victim.hp)
      if (score >= best || !victim.airborne && (!visible(guard, tx, ty) || !military.visible(victim, dx, dy))) continue
      post = index
      foe = district
      best = score
    }
  }
  if (!foe) return noTarget
  engage()
  foe.military.alert()
  const key = foreignPost + k
  const last = locks.get(key)
  const spawnedAt = foe.military.guards[post].spawnedAt
  if (last?.x !== foe.x || last.y !== foe.y || last.index !== post || last.spawnedAt !== spawnedAt) {
    locks.set(key, { x: foe.x, y: foe.y, index: post, spawnedAt })
  }
  return key
}
