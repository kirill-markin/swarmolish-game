import { baseDamage } from '../content/creatures.ts'
import type { GuardSnapshot, Heal, Level, Point, Repair, Site } from '../world.ts'

export const supportRange = 210
export const repairInterval = 60
const repairFraction = 0.03
const maxRepair = 80
const allowanceFraction = 0.25
export const healing = 64

function repairAmount(maxHp: number, fraction: number): number {
  return Math.round(maxHp / baseDamage * fraction) * baseDamage
}

export function repairAllowance({ maxHp }: Site): number {
  return repairAmount(maxHp, allowanceFraction)
}

export function supportingTower(level: Level, hp: readonly number[], kind: 'workshop' | 'arsenal' | 'hospital', target: Point): number {
  return level.towers.findIndex((tower, i) => tower.kind === kind && tower !== target && hp[level.buildings.length + i]
    && (tower.x - target.x) ** 2 + (tower.y - target.y) ** 2 <= supportRange ** 2)
}

export function repairBuildings(level: Level, buildings: readonly Site[], hp: number[], remaining: number[], tick: number): Repair[] {
  const repairs: Repair[] = []
  for (let target = 0; target < buildings.length; target++) {
    const { maxHp } = buildings[target]
    if (!hp[target] || hp[target] >= maxHp || !remaining[target]) continue
    const workshop = supportingTower(level, hp, 'workshop', buildings[target])
    if (workshop < 0) continue
    const pulse = Math.max(baseDamage, repairAmount(maxHp, repairFraction))
    const amount = Math.min(pulse, maxRepair, maxHp - hp[target], remaining[target])
    hp[target] += amount
    remaining[target] -= amount
    repairs.push({ workshop, target, tick })
  }
  return repairs
}

export function healGuards(level: Level, hp: readonly number[], guards: (Omit<GuardSnapshot, 'hp'> & { hp: number })[], tick: number): Heal[] {
  const heals: Heal[] = []
  for (const [i, guard] of guards.entries()) {
    const { maxHp } = level.guards[i].creature.body
    if (!guard.hp || guard.hp >= maxHp) continue
    const hospital = supportingTower(level, hp, 'hospital', guard)
    if (hospital < 0) continue
    guard.hp = Math.min(maxHp, guard.hp + healing)
    heals.push({ hospital, guard: i, tick })
  }
  return heals
}
