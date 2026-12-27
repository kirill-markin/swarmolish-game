import type { Building, Level, Point, Repair } from '../world.ts'

export const supportRange = 210
export const repairInterval = 60

export function supportingTower(level: Level, hp: readonly number[], kind: 'workshop' | 'arsenal', target: Point): number {
  return level.towers.findIndex((tower, i) => tower.kind === kind && tower !== target && hp[level.buildings.length + i]
    && (tower.x - target.x) ** 2 + (tower.y - target.y) ** 2 <= supportRange ** 2)
}

export function repairBuildings(level: Level, buildings: readonly Building[], hp: number[], tick: number): Repair[] {
  const repairs: Repair[] = []
  // One point per pulse, even in overlapping fields. A lone archer can outpace repairs.
  for (let target = 0; target < buildings.length; target++) {
    if (!hp[target] || hp[target] >= buildings[target].maxHp) continue
    const workshop = supportingTower(level, hp, 'workshop', buildings[target])
    if (workshop < 0) continue
    hp[target]++
    repairs.push({ workshop, target, tick })
  }
  return repairs
}
