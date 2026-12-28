import { races, type Race, type Tier } from './races.ts'

export const faction = { player: 0, enemy: 1 } as const
export type Faction = typeof faction[keyof typeof faction]
export type Appearance = Readonly<{ kind: 'infantry' | 'archer' | 'armoredGuard', height: number }>
export type Body = Readonly<{ radius: number, speed: number, maxHp: number }>
// Defenders measure aggro and leash from home. Attackers measure aggro from their current position.
export type Behavior = Readonly<
  | { kind: 'assault', aggro: number }
  | { kind: 'defend', aggro: number, leash: number }
>

// Trigger is the gap between body edges. The first windup frame is tick zero.
export type Attack = Readonly<{
  trigger: number
  damage: number
  ticks: number
  impactTick: number
} & ({ shape: 'single', wallDamage: number } | { shape: 'arrow', flightTicks: number, minRange: number, resumeRange: number, retreatSpeed: number } | { shape: 'forwardCircle', areaRadius: number })>

export type Creature = Readonly<{
  faction: Faction
  appearance: Appearance
  body: Body
  behavior: Behavior
  attacks: readonly [Attack]
}>

export const baseDamage = 4

export const infantry = {
  faction: faction.player,
  appearance: { kind: 'infantry', height: 21 },
  body: { radius: 4.5, speed: 2.4, maxHp: 40 },
  behavior: { kind: 'assault', aggro: 96 },
  attacks: [{ shape: 'single', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 23, impactTick: 7 }],
} as const satisfies Creature

export const archer = {
  faction: faction.player,
  appearance: { kind: 'archer', height: 21 },
  body: { radius: infantry.body.radius, speed: 2, maxHp: 24 },
  behavior: { kind: 'assault', aggro: 96 },
  attacks: [{
    shape: 'arrow', minRange: 25, resumeRange: 40, trigger: 72, retreatSpeed: 0.6,
    damage: baseDamage, ticks: 42, impactTick: 21, flightTicks: 9,
  }],
} as const satisfies Creature

export const troop = { infantry: 0, archer: 1 } as const
export type Troop = typeof troop[keyof typeof troop]
export const troops = [infantry, archer] as const

export function defender(race: Race, tier: Tier, maxHp: number, damage: number, areaRadius: number) {
  const { speed, ticks } = races[race].defenders[tier]
  return {
    faction: faction.enemy,
    tier,
    appearance: { kind: 'armoredGuard', height: 63 },
    body: { radius: 3 * infantry.body.radius, speed, maxHp },
    behavior: { kind: 'defend', aggro: 112, leash: 72 },
    attacks: [{ shape: 'forwardCircle', trigger: 10, areaRadius, damage, ticks, impactTick: 21 }],
  } as const satisfies Creature & { tier: Tier }
}

export function resolveGuard(maxHp: number, damage: number, areaRadius: number) {
  return defender('humans', 1, maxHp, damage, areaRadius)
}

export const guard = resolveGuard(1120, 100, 29)
export type Guard = ReturnType<typeof defender>
