import { faction } from './battle-rules.ts'
import type { Race } from './races.ts'
import { canAttack, unitCatalogs, unitFor, type UnitDefinition, type UnitSlot } from './units.ts'

export { baseDamage, type Attack, type Body } from './units.ts'

export { faction }
export type Faction = typeof faction[keyof typeof faction]
const humanOpening = unitCatalogs.humans.opening
export const troop = { infantry: humanOpening.frontline, archer: humanOpening.ranged } as const

function openingTroop<T extends 'single' | 'arrow'>(id: UnitSlot, shape: T) {
  const { body, powers } = unitFor('humans', id)
  const attack = powers.find((power): power is Extract<typeof power, { shape: T }> => power.shape === shape)
  if (!attack) throw new RangeError(`Opening unit ${id} needs a ${shape} attack`)
  return { body, attacks: [attack] } as const
}

export const infantry = /* @__PURE__ */ openingTroop(troop.infantry, 'single')
export const archer = /* @__PURE__ */ openingTroop(troop.archer, 'arrow')

export type BattleUnit = Readonly<Pick<UnitDefinition, 'name' | 'combatRole' | 'body' | 'runPhasePerUnit' | 'appearance' | 'movement' | 'powers' | 'art' | 'post' | 'spawnCooldownTicks'> & {
  id: UnitSlot
  race: Race
  faction: Faction
  summonLimit?: number
  reinforced?: boolean
}>

export type SettlementUnit = BattleUnit & Readonly<{
  faction: typeof faction.enemy
  behavior: Readonly<{ kind: 'defend', aggro: number, leash: number }>
}>

export function settlementUnit(race: Race, id: UnitSlot): SettlementUnit {
  const spec = unitFor(race, id)
  return {
    ...spec, id, race, faction: faction.enemy,
    behavior: { kind: 'defend', aggro: 112, leash: canAttack(spec.powers) ? 72 : 144 },
  }
}
