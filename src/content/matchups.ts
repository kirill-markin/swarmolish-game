import { armor, armorDamage } from './armor.ts'
import { bolt, canBreach, fireArrows } from './battle-rules.ts'
import { role } from './combat-roles.ts'
import type { Ranks } from './training.ts'
import type { MaterialCombat, MaterialRecipe } from './materials.ts'
import type { Attack } from './units.ts'

export type DamageTarget = number | Readonly<{ armor: number } & ({ material: MaterialCombat } | { wall: MaterialCombat })>

const matchups = {
  blade:   { wood: 1,   stone: 0 },
  cleave:  { wood: .25, stone: 0 },
  breaker: { wood: .5,  stone: 0 },
  bow:     { wood: 0,   stone: 0 },
  siege:   { wood: 1,   stone: 1.5 },
} as const satisfies Record<string, Record<MaterialRecipe, number>>
export type DamageProfile = keyof typeof matchups

export function demolitionTroopSplash(damage: number): number {
  return Math.round(damage * .35)
}

// Direct damage before temporary shields, terrain and remaining HP.
export function resolveDamage(attack: Attack, target: DamageTarget, kind?: number, upgrades?: Ranks): number {
  const { profile, penetration } = attack
  if (typeof target === 'number') {
    if (profile === 'siege') return 0
    const breaker = profile === 'breaker' && target > 0
    const damage = armorDamage(breaker ? attack.damage * 1.25 : attack.damage, target, penetration)
    return breaker && kind === role.crusher && upgrades?.['demons.infantry.armorDamage'] ? Math.round(damage * 2.5) : damage
  }

  const wall = 'wall' in target
  if (wall && !canBreach(attack)) return 0
  const surface = (wall ? target.wall : target.material).resistance
  const scale = profile && surface ? matchups[profile][surface] : 1
  if (!scale) return 0
  const breach = wall && profile === 'siege' ? 4 / 3 : 1
  const damage = armorDamage(attack.damage * scale * breach, target.armor, penetration)
  if (kind === role.peasant && surface === 'wood' && upgrades?.['humans.worker.woodDamage']) return damage * 3
  if (kind === role.ram && wall && upgrades?.['humans.engineer.breachDamage']) return damage * 3
  if (kind === role.demolition && wall && surface === 'stone' && upgrades?.['demons.engineer.stone']) return damage * 2
  return damage
}

const bolts = Array.from({ length: armor.wall + 1 }, (_, defense) => armorDamage(bolt.damage, defense, 0))

export function resolveGarrisonDamage(defense: number): number {
  return bolts[defense] ?? armorDamage(bolt.damage, defense, 0)
}

export type ArrowBurn = Readonly<{ duration: number, damage: number, interval: number }>

// Ignition can deal damage even when the direct hit is resisted.
export function materialBurn({ ignition }: MaterialCombat): ArrowBurn | undefined {
  if (!ignition) return
  const { pulses, interval, damage } = fireArrows
  return { duration: Math.max(1, Math.round(pulses * ignition.pulseScale)) * interval,
    damage: Math.max(1, Math.round(damage * ignition.damageScale)), interval }
}
