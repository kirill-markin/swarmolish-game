import { baseDamage, type Guard, type SettlementUnit } from '../content/creatures.ts'
import { canAttack } from '../content/units.ts'
import type { Support } from '../content/buildings.ts'
import { towerSpec, type GuardSnapshot, type Heal, type Level, type Point, type Repair, type Site } from '../world.ts'

export const repairInterval = 60

function repairAmount(maxHp: number, fraction: number): number {
  return Math.round(maxHp / baseDamage * fraction) * baseDamage
}

export function repairAllowance({ maxHp }: Site): number {
  return repairAmount(maxHp, 0.25)
}

export function inSupportRange(source: Point, target: Point, range: number): boolean {
  return source !== target && (source.x - target.x) ** 2 + (source.y - target.y) ** 2 <= range ** 2
}

export function guardReceivesSupport(kind: Exclude<Support['kind'], 'repair'>, creature: Guard | SettlementUnit): boolean {
  return kind === 'heal' || canAttack('powers' in creature ? creature.powers : creature.attacks)
}

type Effect<K extends Support['kind']> = Extract<Support, { kind: K }>

export function supportingTower<K extends Support['kind']>(level: Level, hp: readonly number[], kind: K, target: Point):
  { index: number, effect: Effect<K> } | undefined {
  for (let index = 0; index < level.towers.length; index++) {
    const tower = level.towers[index]
    if (!hp[level.buildings.length + index]) continue
    const effect = towerSpec(level.race, tower).support
    if (effect?.kind === kind && inSupportRange(tower, target, effect.range)) {
      return { index, effect: effect as Effect<K> }
    }
  }
}

export function repairBuildings(level: Level, buildings: readonly Site[], hp: number[], remaining: number[], tick: number): Repair[] {
  const repairs: Repair[] = []
  for (let target = 0; target < buildings.length; target++) {
    const { maxHp } = buildings[target]
    if (!hp[target] || hp[target] >= maxHp || !remaining[target]) continue
    const source = supportingTower(level, hp, 'repair', buildings[target])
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

export function healGuards(level: Level, hp: readonly number[], guards: readonly GuardSnapshot[],
  restore: (index: number, amount: number) => number, tick: number): Heal[] {
  const heals: Heal[] = []
  for (const [i, guard] of guards.entries()) {
    const { maxHp } = level.guards[i].creature.body
    if (!guard.hp || guard.hp >= maxHp) continue
    const source = supportingTower(level, hp, 'heal', guard)
    if (source && restore(i, source.effect.amount)) heals.push({ hospital: source.index, guard: i, tick })
  }
  return heals
}
