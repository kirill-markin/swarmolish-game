import { materials, type Material } from './content/buildings.ts'
import { fireArrowBurn, resolveDamage, resolveGarrisonDamage, type DamageModifiers, type DamageTarget } from './content/matchups.ts'
import { wallAttack, type Attack } from './content/units.ts'
import type { ContextualDamageRows } from './handbook.ts'
import { abilityLabels } from './progression-labels.ts'
import { stepMs } from './world.ts'

export type Row = readonly [label: string, value: string]

const capitalized = (material: Material) => material[0].toUpperCase() + material.slice(1)
const hp = (damage: number) => damage ? `${damage} HP` : '0 HP · Immune'

export const contextualDamageRows: ContextualDamageRows = ({ side, stats }, { army }) => {
  const [power] = stats.powers
  if (power.shape === 'heal') return []

  const player = side === 'player'
  const modifiers: DamageModifiers = player
    ? { siegecraft: army.abilities.has('siegecraft'), deadeye: army.abilities.has('deadeye') }
    : {}
  const fury = player && army.spells.has('fury') ? { ...modifiers, fury: true } : undefined
  const hit = (attack: Attack, target: DamageTarget) => {
    const damage = resolveDamage(attack, target, modifiers)
    return fury && damage ? `${hp(damage)} · ${hp(resolveDamage(attack, target, fury))} with Fury` : hp(damage)
  }
  const opponents = player ? 'defenders' : 'attackers'
  const rows: Row[] = [
    ['Direct damage per target', player
      ? 'Includes learned attack bonuses. Before remaining HP caps, shields and situational effects.'
      : 'Before remaining HP caps, shields and any nearby barracks bonus. Nearby arsenals can shorten attack recovery.'],
    [`Light ${opponents}`, hit(power, 'light')],
    [`Armored ${opponents}`, hit(power, 'armored')],
  ]
  if (!player) return rows

  const surfaces = Object.keys(materials) as Material[]
  for (const material of surfaces) rows.push([`${capitalized(material)} building`, hit(power, material)])
  const wall = wallAttack(stats)
  if (wall) {
    for (const material of surfaces) rows.push([`${capitalized(material)} wall`, hit(wall, { wall: material })])
  } else rows.push(['Walls', 'Cannot strike walls'])

  if (fury) rows.push(['Fury', 'Temporary spell bonus. Fury must be active when the hit lands.'])
  const burn = fireArrowBurn(power, 'wood', army.abilities.has('fireArrows'))
  if (burn) {
    const seconds = (burn.interval * stepMs / 1000).toFixed(2)
    rows.push([abilityLabels.fireArrows.name,
      `Wood buildings only. One isolated hit starts a burn that deals ${hp(burn.damage)} every ${burn.interval} ticks (${seconds} s) for ${burn.duration / burn.interval} pulses. Hits while it burns refresh the duration and keep the existing pulse cadence.`])
  }
  return rows
}

export function garrisonDamageRows(): Row[] {
  return [
    ['Garrison damage per arrow', 'Before remaining HP caps, shields and situational effects.'],
    ['Light attackers', hp(resolveGarrisonDamage('light'))],
    ['Armored attackers', hp(resolveGarrisonDamage('armored'))],
  ]
}
