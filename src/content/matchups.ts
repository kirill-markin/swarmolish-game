import { bolt, fireArrows } from './battle-rules.ts'
import type { MaterialCombat, MaterialRecipe } from './materials.ts'
import type { Attack, Body, Power } from './units.ts'

export type BodyClass = 'light' | 'armored'
export type DamageTarget = BodyClass | MaterialCombat | Readonly<{ wall: MaterialCombat }>
type Resistance = Readonly<Record<BodyClass | MaterialRecipe, number>>

const matchups = {
  blade:   { light: 1,   armored: .5,   wood: 1,   brick: 0,    stone: 0 },
  cleave:  { light: 1,   armored: .5,   wood: .25, brick: 0,    stone: 0 },
  breaker: { light: 1,   armored: 1.25, wood: .5,  brick: 0,    stone: 0 },
  duel:    { light: .5,  armored: 1.5,  wood: .1,  brick: 0,    stone: 0 },
  bow:     { light: 1,   armored: .25,  wood: 0,   brick: 0,    stone: 0 },
  bolt:    { light: 1,   armored: 1.25, wood: .1,  brick: 0,    stone: 0 },
  siege:   { light: .05, armored: 0,    wood: 1,   brick: 1.25, stone: 1.5 },
} as const satisfies Record<string, Resistance>
export type DamageProfile = keyof typeof matchups

export type DamageModifiers = Readonly<{
  siegecraft?: boolean
  deadeye?: boolean
  fury?: boolean
  barracks?: number
}>

export function bodyClass(body: Body): BodyClass {
  return body.armor ?? 'light'
}

function wholeDamage(damage: number): number {
  return damage > 0 ? Math.max(1, Math.round(damage)) : 0
}

// Damage before remaining HP, temporary shields and immunity.
export function resolveDamage(attack: Attack, target: DamageTarget, modifiers: DamageModifiers): number {
  const body = typeof target === 'string'
  const wall = !body && 'wall' in target
  if (wall && attack.shape !== 'single') return 0
  const surface = body ? target : (wall ? target.wall : target).resistance
  const matchup = attack.profile === undefined || surface === undefined ? 1 : matchups[attack.profile][surface]
  if (!matchup) return 0
  const base = wall && attack.shape === 'single' ? attack.wallDamage : attack.damage
  const boosted = modifiers.barracks ? Math.round(base * modifiers.barracks) : base
  const bonus = body ? modifiers.deadeye && attack.shape === 'arrow' ? 2 : 1
    : !wall && modifiers.siegecraft ? 1.5 : 1
  return wholeDamage(boosted * matchup * bonus * (modifiers.fury ? 2 : 1))
}

export function resolveGarrisonDamage(target: BodyClass): number {
  return wholeDamage(bolt.damage * matchups.bow[target])
}

export type ArrowBurn = Readonly<{ duration: number, damage: number, interval: number }>

// Ignition is a separate effect from the direct arrow impact.
export function fireArrowBurn(power: Power, target: DamageTarget, learned: boolean): ArrowBurn | undefined {
  if (!learned || power.shape !== 'arrow' || typeof target !== 'object' || 'wall' in target) return
  const { ignition } = target
  if (!ignition) return
  const { pulses, interval, damage } = fireArrows
  return { duration: Math.max(1, Math.round(pulses * ignition.pulseScale)) * interval,
    damage: Math.max(1, Math.round(damage * ignition.damageScale)), interval }
}
