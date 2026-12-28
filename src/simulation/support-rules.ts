import type { Guard, SettlementUnit } from '../content/creatures.ts'
import { baseDamage, canAttack } from '../content/battle-rules.ts'
import type { Support } from '../content/buildings.ts'
import type { Level, Point, Site } from '../world.ts'

export const repairInterval = 60

export function repairAmount(maxHp: number, fraction: number): number {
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

export function supportAt<K extends Support['kind']>(level: Level, hp: readonly number[], kind: K, target: Point, effectFor: (index: number) => Support | undefined):
  { index: number, effect: Effect<K> } | undefined {
  for (let index = 0; index < level.towers.length; index++) {
    const tower = level.towers[index]
    if (!hp[level.buildings.length + index]) continue
    const effect = effectFor(index)
    if (effect?.kind === kind && inSupportRange(tower, target, effect.range)) {
      return { index, effect: effect as Effect<K> }
    }
  }
}
