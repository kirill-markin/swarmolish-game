import * as defenses from './defenses.ts'
import { troop } from '../content/creatures.ts'
import { unitCatalogs, type UnitCatalog, type UnitSlot } from '../content/units.ts'
import type { Level } from '../world.ts'
import { createBattleHorde } from './battle-horde.ts'
import { prepareBattle, resolveBattleInput } from './battle-input.ts'

export function createArmyHorde(level: Level & { roster: readonly UnitSlot[] }, sessionId: number) {
  return createBattleHorde(resolveBattleInput(level, level.roster), sessionId, defenses)
}

// Standalone combat fixtures can use catalog-local slots and custom unit definitions.
export function resolveCatalogBattle(level: Level, catalog: UnitCatalog, slots: readonly UnitSlot[]) {
  return prepareBattle(level, slots, catalog.opening.starter, id => {
    const spec = catalog.bySlot.get(id)
    if (!spec) throw new RangeError(`Unknown ${catalog.race} unit slot ${id}`)
    return spec
  })
}

export function createHorde(level: Level, sessionId: number, catalog?: UnitCatalog) {
  const units = catalog ?? unitCatalogs.humans
  const slots = level.roster ?? units.order.map(({ slot }) => slot)
  const input = resolveCatalogBattle(level, units, slots)
  return createBattleHorde(catalog ? input : { ...input, legacyBrush: troop }, sessionId, defenses)
}
