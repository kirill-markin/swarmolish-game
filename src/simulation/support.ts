import { baseDamage } from '../content/creatures.ts'
import { outposts } from '../content/buildings.ts'
import type { GuardSnapshot, Heal, Level, Point, Repair, Site } from '../world.ts'

export { supportRange } from '../content/buildings.ts'
export const repairInterval = 60
const repair = outposts.workshop.support
export const healing = outposts.hospital.support.amount

function repairAmount(maxHp: number, fraction: number): number {
  return Math.round(maxHp / baseDamage * fraction) * baseDamage
}

export function repairAllowance({ maxHp }: Site): number {
  return repairAmount(maxHp, repair.allowance)
}

export function supportingTower(level: Level, hp: readonly number[], kind: 'workshop' | 'arsenal' | 'hospital' | 'barracks', target: Point, eligible?: (index: number) => boolean): number {
  const { range } = outposts[kind].support
  return level.towers.findIndex((tower, i) => tower.kind === kind && tower !== target && hp[level.buildings.length + i]
    && (tower.x - target.x) ** 2 + (tower.y - target.y) ** 2 <= range ** 2 && (!eligible || eligible(i)))
}

export function repairBuildings(level: Level, buildings: readonly Site[], hp: number[], remaining: number[], tick: number): Repair[] {
  const repairs: Repair[] = []
  for (let target = 0; target < buildings.length; target++) {
    const { maxHp } = buildings[target]
    if (!hp[target] || hp[target] >= maxHp || !remaining[target]) continue
    const workshop = supportingTower(level, hp, 'workshop', buildings[target])
    if (workshop < 0) continue
    const pulse = Math.max(baseDamage, repairAmount(maxHp, repair.fraction))
    const amount = Math.min(pulse, repair.maxPerPulse, maxHp - hp[target], remaining[target])
    hp[target] += amount
    remaining[target] -= amount
    repairs.push({ workshop, target, tick })
  }
  return repairs
}

export function healGuards(level: Level, hp: readonly number[], guards: readonly GuardSnapshot[],
  restore: (index: number, amount: number) => number, tick: number): Heal[] {
  const heals: Heal[] = []
  for (const [i, guard] of guards.entries()) {
    const { maxHp } = level.guards[i].creature.body
    if (!guard.hp || guard.hp >= maxHp) continue
    const hospital = supportingTower(level, hp, 'hospital', guard)
    if (hospital < 0) continue
    if (restore(i, healing)) heals.push({ hospital, guard: i, tick })
  }
  return heals
}
