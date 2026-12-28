import { baseDamage } from '../content/battle-rules.ts'
import type { Support } from '../content/buildings.ts'
import type { GuardSnapshot, Heal, Point, Repair, Site } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import { repairAmount, supportAt } from './support-rules.ts'

export function battleSupportingTower<K extends Support['kind']>(level: BattleInput, hp: readonly number[], kind: K, target: Point, eligible?: (index: number) => boolean) {
  return supportAt(level, hp, kind, target, i => !eligible || eligible(i) ? level.towerRules[i].support : undefined)
}

export function repairBuildings(level: BattleInput, buildings: readonly Site[], hp: number[], remaining: number[], tick: number): Repair[] {
  const repairs: Repair[] = []
  for (let target = 0; target < buildings.length; target++) {
    const { maxHp } = buildings[target]
    if (!hp[target] || hp[target] >= maxHp || !remaining[target]) continue
    const source = battleSupportingTower(level, hp, 'repair', buildings[target])
    if (!source) continue
    const { index: workshop, effect: repair } = source
    const pulse = Math.max(baseDamage, repairAmount(maxHp, repair.fraction))
    const amount = Math.min(pulse, repair.maxPerPulse, maxHp - hp[target], remaining[target])
    hp[target] += amount
    remaining[target] -= amount
    repairs.push({ workshop, target, tick })
  }
  return repairs
}

export function healGuards(level: BattleInput, hp: readonly number[], guards: readonly GuardSnapshot[],
  restore: (index: number, amount: number) => number, tick: number): Heal[] {
  const heals: Heal[] = []
  for (const [i, guard] of guards.entries()) {
    const { maxHp } = level.guards[i].creature.body
    if (!guard.hp || guard.hp >= maxHp) continue
    const source = battleSupportingTower(level, hp, 'heal', guard)
    if (source && restore(i, source.effect.amount)) heals.push({ hospital: source.index, guard: i, tick })
  }
  return heals
}
