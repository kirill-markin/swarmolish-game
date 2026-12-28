import type { Race, Tier } from './races.ts'
import { greatswords, unit, unitFor, type Attack, type Body, type UnitDefinition, type UnitId } from './units.ts'

export { baseDamage, type Attack, type Body } from './units.ts'

export const faction = { player: 0, enemy: 1 } as const
export type Faction = typeof faction[keyof typeof faction]
export type Appearance = Readonly<{ kind: 'infantry' | 'archer' | 'armoredGuard', height: number }>
// Defenders measure aggro and leash from home. Attackers measure aggro from their current position.
export type Behavior = Readonly<
  | { kind: 'assault', aggro: number }
  | { kind: 'defend', aggro: number, leash: number }
>

export type Creature = Readonly<{
  faction: Faction
  appearance: Appearance
  body: Body
  behavior: Behavior
  attacks: readonly [Attack]
}>

export const troop = { infantry: unit.infantry, archer: unit.archer } as const
export type Troop = typeof troop[keyof typeof troop]

const infantrySpec = /* @__PURE__ */ unitFor('humans', troop.infantry)
const archerSpec = /* @__PURE__ */ unitFor('humans', troop.archer)

export const infantry = {
  faction: faction.player,
  appearance: { kind: infantrySpec.appearance.kind, height: infantrySpec.appearance.height },
  body: infantrySpec.body,
  behavior: { kind: 'assault', aggro: 96 },
  attacks: infantrySpec.powers,
} as const satisfies Creature

export const archer = {
  faction: faction.player,
  appearance: { kind: archerSpec.appearance.kind, height: archerSpec.appearance.height },
  body: archerSpec.body,
  behavior: { kind: 'assault', aggro: 96 },
  attacks: archerSpec.powers,
} as const satisfies Creature

export const troops = [infantry, archer] as const

export function defender(race: Race, tier: Tier, maxHp: number, damage: number, areaRadius: number) {
  const { appearance, body, powers: [strike] } = unitFor(race, unit.greatsword)
  return {
    faction: faction.enemy,
    tier,
    appearance: { kind: appearance.kind, height: appearance.height },
    body: { ...body, speed: body.speed + tier * .1, maxHp },
    behavior: { kind: 'defend', aggro: 112, leash: 72 },
    attacks: [{ ...strike, ticks: legacyGuardTicks[race][tier], areaRadius, damage }],
  } as const satisfies Creature & { tier: Tier }
}

const legacyGuardTicks = { humans: [52, 45, 40], demons: [54, 47, 42] } as const

export function resolveGuard(maxHp: number, damage: number, areaRadius: number) {
  return defender('humans', 1, maxHp, damage, areaRadius)
}

export const guard = /* @__PURE__ */ resolveGuard(1120, 100, 29)
export type Guard = ReturnType<typeof defender>

export type BattleUnit = Readonly<Pick<UnitDefinition, 'name' | 'body' | 'appearance' | 'movement' | 'powers'> & {
  id: UnitId
  race: Race
  faction: Faction
  structureRange?: number
}>

export type SettlementUnit = BattleUnit & Readonly<{
  faction: typeof faction.enemy
  behavior: Extract<Behavior, { kind: 'defend' }>
}>

export function settlementUnit(race: Race, id: UnitId): SettlementUnit {
  const spec = unitFor(race, id)
  return {
    ...spec, id, race, faction: faction.enemy,
    behavior: { kind: 'defend', aggro: 112, leash: spec.powers[0].shape === 'heal' ? 144 : 72 },
  }
}

export function defenderUnit(creature: Guard | SettlementUnit, race: Race): SettlementUnit {
  if ('id' in creature) return creature
  const { tier, body, behavior, attacks: powers } = creature
  const id = greatswords[tier]
  return { ...unitFor(race, id), id, race, faction: faction.enemy, body, behavior, powers, movement: { kind: 'ground' } }
}
