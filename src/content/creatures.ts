import { faction } from './battle-rules.ts'
import type { Race, Tier } from './races.ts'
import { canAttack, guardSpec, unitCatalogs, unitFor, type Attack, type Body, type UnitDefinition, type UnitSlot } from './units.ts'

export { baseDamage, type Attack, type Body } from './units.ts'

export { faction }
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

const humanOpening = unitCatalogs.humans.opening
export const troop = { infantry: humanOpening.frontline, archer: humanOpening.ranged } as const
export type Troop = typeof troop[keyof typeof troop]

function legacyTroop(kind: 'infantry' | 'archer') {
  const spec = unitFor('humans', troop[kind])
  const attack = kind === 'archer' ? spec.powers.find(power => power.shape === 'arrow') : spec.powers.find(power => power.shape === 'single')
  if (!attack) throw new RangeError(`Invalid legacy attack for ${kind}`)
  return {
    faction: faction.player,
    appearance: { kind, height: spec.appearance.height },
    body: spec.body,
    behavior: { kind: 'assault', aggro: 96 },
    attacks: [attack],
  } as const satisfies Creature
}

export const infantry = /* @__PURE__ */ legacyTroop('infantry')
function legacyArcher() {
  const spec = legacyTroop('archer')
  const [bow] = spec.attacks
  if (bow.shape !== 'arrow') throw new RangeError('The legacy Archer needs an arrow attack')
  return { ...spec, attacks: [bow] } as const
}
export const archer = /* @__PURE__ */ legacyArcher()

export const troops = [infantry, archer] as const

export function defender(race: Race, tier: Tier, maxHp: number, damage: number, areaRadius: number) {
  const { appearance, body, strike } = guardSpec(race, tier)
  return {
    faction: faction.enemy,
    tier,
    appearance: { kind: appearance.kind, height: appearance.height },
    body: { ...body, maxHp },
    behavior: { kind: 'defend', aggro: 112, leash: 72 },
    attacks: [{ ...strike, areaRadius, damage }],
  } as const satisfies Creature & { tier: Tier }
}

export function resolveGuard(maxHp: number, damage: number, areaRadius: number) {
  return defender('humans', 1, maxHp, damage, areaRadius)
}

const knight = /* @__PURE__ */ guardSpec('humans', 1)
export const guard = /* @__PURE__ */ resolveGuard(knight.body.maxHp, knight.strike.damage, knight.strike.areaRadius)
export type Guard = ReturnType<typeof defender>

export type BattleUnit = Readonly<Pick<UnitDefinition, 'name' | 'body' | 'appearance' | 'movement' | 'powers' | 'art' | 'post' | 'spawnCooldownTicks'> & {
  id: UnitSlot
  race: Race
  faction: Faction
  structureRangeBonus?: number
}>

export type SettlementUnit = BattleUnit & Readonly<{
  faction: typeof faction.enemy
  behavior: Extract<Behavior, { kind: 'defend' }>
}>

export function settlementUnit(race: Race, id: UnitSlot): SettlementUnit {
  const spec = unitFor(race, id)
  return {
    ...spec, id, race, faction: faction.enemy,
    behavior: { kind: 'defend', aggro: 112, leash: canAttack(spec.powers) ? 72 : 144 },
  }
}

export function defenderUnit(creature: Guard | SettlementUnit, race: Race): SettlementUnit {
  if ('id' in creature) return creature
  const { tier, body, behavior, attacks: powers } = creature
  const id = unitCatalogs[race].guards[tier]
  return { ...unitFor(race, id), id, race, faction: faction.enemy, body, behavior, powers }
}
