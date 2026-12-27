export const faction = { player: 0, enemy: 1 } as const
export type Faction = typeof faction[keyof typeof faction]
export type Appearance = Readonly<{ kind: 'infantry' | 'archer' | 'armoredGuard', height: number }>
export type Body = Readonly<{ radius: number, speed: number, maxHp: number }>
// Defenders measure aggro and leash from home. Attackers measure aggro from their current position.
export type Behavior = Readonly<
  | { kind: 'assault', aggro: number }
  | { kind: 'defend', aggro: number, leash: number }
>

// Trigger is the gap between body edges. A circle hits centers within areaRadius
// of the stationary attacker. The first windup frame is tick zero.
export type Attack = Readonly<{
  trigger: number
  damage: number
  ticks: number
  impactTick: number
} & ({ shape: 'single', wallDamage: number } | { shape: 'arrow', flightTicks: number, minRange: number, resumeRange: number, retreatSpeed: number } | { shape: 'circle', areaRadius: number })>

export type Creature = Readonly<{
  faction: Faction
  appearance: Appearance
  body: Body
  behavior: Behavior
  attacks: readonly [Attack]
}>

export const infantry = {
  faction: faction.player,
  appearance: { kind: 'infantry', height: 21 },
  body: { radius: 4.5, speed: 2.4, maxHp: 10 },
  behavior: { kind: 'assault', aggro: 96 },
  attacks: [{ shape: 'single', trigger: 3, damage: 1, wallDamage: 0.5, ticks: 23, impactTick: 7 }],
} as const satisfies Creature

export const archer = {
  faction: faction.player,
  appearance: { kind: 'archer', height: 21 },
  body: { radius: infantry.body.radius, speed: 2, maxHp: 6 },
  behavior: { kind: 'assault', aggro: 96 },
  attacks: [{
    shape: 'arrow', minRange: 25, resumeRange: 40, trigger: 72, retreatSpeed: 0.6,
    damage: 1, ticks: 42, impactTick: 21, flightTicks: 9,
  }],
} as const satisfies Creature

export const troop = { infantry: 0, archer: 1 } as const
export type Troop = typeof troop[keyof typeof troop]
export const troops = [infantry, archer] as const

export const guard = {
  faction: faction.enemy,
  appearance: { kind: 'armoredGuard', height: 63 },
  body: { radius: 3 * infantry.body.radius, speed: 0.8, maxHp: 280 },
  behavior: { kind: 'defend', aggro: 112, leash: 72 },
  attacks: [{ shape: 'circle', trigger: 5, areaRadius: 26, damage: 25, ticks: 45, impactTick: 18 }],
} as const satisfies Creature

export function resolveGuard(maxHp: number, damage: number, areaRadius: number) {
  return {
    ...guard,
    body: { ...guard.body, maxHp },
    attacks: [{ ...guard.attacks[0], damage, areaRadius }],
  } as const satisfies Creature
}

export type Guard = ReturnType<typeof resolveGuard>
