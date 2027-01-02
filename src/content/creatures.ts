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

// Friendly equipment shares the instance's team field, after both factions and neutral scenery.
export const gilded = 3, jade = 4, fiery = 5, ember = 6
export type Equipment = typeof gilded | typeof jade | typeof fiery | typeof ember

export type BattleUnit = Readonly<Pick<UnitDefinition, 'name' | 'combatRole' | 'body' | 'runPhasePerUnit' | 'appearance' | 'movement' | 'powers' | 'art' | 'post' | 'spawnCooldownTicks' | 'deathCooldownTicks'> & {
  id: UnitSlot
  race: Race
  faction: Faction
  summonLimit?: number
  equipment?: Equipment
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
