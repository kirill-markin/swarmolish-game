import { bolt, outposts, type Material } from './buildings.ts'
import type { Attack, Body, Power } from './units.ts'
import { abilities } from '../progression.ts'

export type BodyClass = 'light' | 'armored'
export type DamageTarget = BodyClass | Material | Readonly<{ wall: Material }>
type Resistance = Readonly<Record<BodyClass | Material, number>>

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
  barracks?: boolean
}>

export function bodyClass(body: Body): BodyClass {
  return body.armor ?? 'light'
}

function wholeDamage(damage: number): number {
  return damage > 0 ? Math.max(1, Math.round(damage)) : 0
}

// Damage before remaining HP, temporary shields and immunity.
export function resolveDamage(attack: Attack, target: DamageTarget, modifiers: DamageModifiers): number {
  const wall = typeof target === 'object'
  if (wall && attack.shape !== 'single') return 0
  const body = target === 'light' || target === 'armored'
  const matchup = matchups[attack.profile][wall ? target.wall : target]
  if (!matchup) return 0
  const base = wall && attack.shape === 'single' ? attack.wallDamage : attack.damage
  const boosted = modifiers.barracks ? Math.round(base * outposts.barracks.support.scale) : base
  const bonus = body ? modifiers.deadeye && attack.shape === 'arrow' ? 2 : 1
    : !wall && modifiers.siegecraft ? 1.5 : 1
  return wholeDamage(boosted * matchup * bonus * (modifiers.fury ? 2 : 1))
}

export function resolveGarrisonDamage(target: BodyClass): number {
  return wholeDamage(bolt.damage * matchups.bow[target])
}

const fire = abilities.fireArrows
const woodBurn = { duration: fire.pulses * fire.interval, damage: fire.damage, interval: fire.interval } as const
export type ArrowBurn = Readonly<{ duration: number, damage: number, interval: number }>

// Ignition is a separate effect from the direct arrow impact.
export function fireArrowBurn(power: Power, target: DamageTarget, learned: boolean): ArrowBurn | undefined {
  return learned && power.shape === 'arrow' && target === 'wood' ? woodBurn : undefined
}
