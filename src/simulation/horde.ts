import * as defenses from './defenses.ts'
import { unitCatalogs, type UnitCatalog } from '../content/units.ts'
import type { Level } from '../world.ts'
import { createBattleHorde } from './battle-horde.ts'
import { resolveBattleInput } from './battle-input.ts'

export function createHorde(level: Level, sessionId: number, catalog?: UnitCatalog) {
  const units = catalog ?? unitCatalogs[level.playerRace ?? 'humans']
  const slots = level.roster ?? units.order.map(({ slot }) => slot)
  return createBattleHorde(resolveBattleInput(level, units, slots), sessionId, defenses)
}
