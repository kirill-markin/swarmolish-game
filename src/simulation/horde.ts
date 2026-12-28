import * as defenses from './defenses.ts'
import { unitCatalogs, type UnitCatalog } from '../content/units.ts'
import type { Level } from '../world.ts'
import { createBattleHorde } from './battle-horde.ts'
import { resolveBattleInput } from './battle-input.ts'

export function createHorde(level: Level, sessionId: number, catalog?: UnitCatalog) {
  const units = catalog ?? unitCatalogs[level.playerRace ?? 'humans']
  return createBattleHorde(resolveBattleInput(level, units, units.order.map(({ slot }) => slot)), sessionId, defenses)
}
