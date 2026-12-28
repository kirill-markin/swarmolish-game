import type { Support } from '../content/buildings.ts'
import { towerSpec, type Level, type Point } from '../world.ts'
import { supportAt } from './support-rules.ts'

export { guardReceivesSupport, inSupportRange, repairAllowance, repairInterval } from './support-rules.ts'

export function supportingTower<K extends Support['kind']>(level: Level, hp: readonly number[], kind: K, target: Point) {
  return supportAt(level, hp, kind, target, i => towerSpec(level.race, level.towers[i]).support)
}
