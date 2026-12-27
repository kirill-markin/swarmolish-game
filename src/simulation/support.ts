import type { Building, Level, Point, Repair } from '../world.ts'

export const supportRange = 210
export const repairInterval = 60
const repairFraction = 0.03
const maxRepair = 20
const allowanceFraction = 0.25

export function repairAllowance({ maxHp }: Building): number {
  return Math.round(maxHp * allowanceFraction)
}

export function supportingTower(level: Level, hp: readonly number[], kind: 'workshop' | 'arsenal', target: Point): number {
  return level.towers.findIndex((tower, i) => tower.kind === kind && tower !== target && hp[level.buildings.length + i]
    && (tower.x - target.x) ** 2 + (tower.y - target.y) ** 2 <= supportRange ** 2)
}

export function repairBuildings(level: Level, buildings: readonly Building[], hp: number[], remaining: number[], tick: number): Repair[] {
  const repairs: Repair[] = []
  for (let target = 0; target < buildings.length; target++) {
    const { maxHp } = buildings[target]
    if (!hp[target] || hp[target] >= maxHp || !remaining[target]) continue
    const workshop = supportingTower(level, hp, 'workshop', buildings[target])
    if (workshop < 0) continue
    const pulse = Math.max(1, Math.round(maxHp * repairFraction))
    const amount = Math.min(pulse, maxRepair, maxHp - hp[target], remaining[target])
    hp[target] += amount
    remaining[target] -= amount
    repairs.push({ workshop, target, tick })
  }
  return repairs
}
