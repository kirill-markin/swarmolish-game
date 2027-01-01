import { bolt, fireArrows } from './battle-rules.ts'
import { role } from './combat-roles.ts'
import type { Ranks } from './training.ts'
import type { MaterialCombat, MaterialRecipe } from './materials.ts'
import type { Attack, Body } from './units.ts'

export type BodyClass = 'light' | 'armored'
export type DamageTarget = BodyClass | MaterialCombat | Readonly<{ wall: MaterialCombat }>
type Resistance = Readonly<Record<BodyClass | MaterialRecipe, number>>

const matchups = {
  blade:   { light: 1, armored: .5,   wood: 1,   stone: 0 },
  cleave:  { light: 1, armored: .25,  wood: .25, stone: 0 },
  breaker: { light: 1, armored: 1.25, wood: .5,  stone: 0 },
  bow:     { light: 1, armored: .25,  wood: 0,   stone: 0 },
  siege:   { light: 0, armored: 0,    wood: 1,   stone: 1.5 },
} as const satisfies Record<string, Resistance>
export type DamageProfile = keyof typeof matchups

export function bodyClass(body: Body): BodyClass {
  return body.armor ?? 'light'
}

function wholeDamage(damage: number): number {
  return damage > 0 ? Math.max(1, Math.round(damage)) : 0
}

export function demolitionTroopSplash(damage: number): number {
  return Math.round(damage * .35)
}

export function demolitionDirectDamage(damage: number, upgradedStoneWall: boolean): number {
  return upgradedStoneWall ? damage * 2 : damage
}

// Damage before remaining HP, temporary shields and immunity.
export function resolveDamage(attack: Attack, target: DamageTarget, kind?: number, upgrades?: Ranks): number {
  const body = typeof target === 'string'
  const wall = !body && 'wall' in target
  if (wall && !('wallDamage' in attack)) return 0
  const surface = body ? target : (wall ? target.wall : target).resistance
  const matchup = attack.profile === undefined || surface === undefined ? 1 : matchups[attack.profile][surface]
  if (!matchup) return 0
  const base = wall && 'wallDamage' in attack ? attack.wallDamage : attack.damage
  const damage = wholeDamage(base * matchup)
  if (upgrades) {
    if (kind === role.peasant && surface === 'wood' && upgrades['humans.worker.woodDamage']) return damage * 3
    if (kind === role.ram && wall && upgrades['humans.engineer.breachDamage']) return damage * 3
    if (kind === role.crusher && surface === 'armored' && upgrades['demons.infantry.armorDamage']) return Math.round(damage * 2.5)
    if (kind === role.demolition) return demolitionDirectDamage(damage, wall && surface === 'stone' && !!upgrades['demons.engineer.stone'])
  }
  return damage
}

export function resolveGarrisonDamage(target: BodyClass): number {
  return wholeDamage(bolt.damage * matchups.bow[target])
}

export type ArrowBurn = Readonly<{ duration: number, damage: number, interval: number }>

// Ignition can deal damage even when the direct hit is resisted.
export function materialBurn({ ignition }: MaterialCombat): ArrowBurn | undefined {
  if (!ignition) return
  const { pulses, interval, damage } = fireArrows
  return { duration: Math.max(1, Math.round(pulses * ignition.pulseScale)) * interval,
    damage: Math.max(1, Math.round(damage * ignition.damageScale)), interval }
}
