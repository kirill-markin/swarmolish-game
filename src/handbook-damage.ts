import { materialFor, materialId, type MaterialCombat, type MaterialRecipe } from './content/materials.ts'
import { fireArrowBurn, resolveDamage, resolveGarrisonDamage, type DamageModifiers, type DamageTarget } from './content/matchups.ts'
import type { Race } from './content/races.ts'
import { unitCatalogs, type Attack } from './content/units.ts'
import type { ContextualDamageRows } from './handbook.ts'
import { abilityLabels } from './progression-labels.ts'
import { stepMs } from './world.ts'

export type Row = readonly [label: string, value: string]

const capitalized = (material: MaterialRecipe) => material[0].toUpperCase() + material.slice(1)
const hp = (damage: number) => damage ? `${damage} HP` : '0 HP · Immune'

export const contextualDamageRows: ContextualDamageRows = ({ side, stats }, { army }) => {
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
  const rows: Row[] = []
  for (const [index, power] of stats.powers.entries()) {
    if (power.shape === 'heal') continue
    const label = stats.powers.length > 1 ? `Power ${index + 1} damage per target` : 'Direct damage per target'
    rows.push([label, player
      ? 'Includes learned attack bonuses. Before remaining HP caps, shields and situational effects.'
      : 'Before remaining HP caps, shields and any nearby barracks bonus. Nearby arsenals can shorten attack recovery.'],
    [`Light ${opponents}`, hit(power, 'light')],
    [`Armored ${opponents}`, hit(power, 'armored')])
    if (!player) continue
    for (const recipe of Object.keys(materialId) as MaterialRecipe[]) {
      rows.push([`${capitalized(recipe)} building`, hit(power, materialFor(materialId[recipe]))])
    }
    if (stats.movement.kind !== 'flight' && power.shape === 'single' && power.wallDamage > 0) {
      for (const recipe of Object.keys(materialId) as MaterialRecipe[]) {
        rows.push([`${capitalized(recipe)} wall`, hit(power, { wall: materialFor(materialId[recipe]) })])
      }
    } else rows.push(['Walls', 'Cannot strike walls'])
  }

  if (fury) rows.push(['Fury', 'Temporary spell bonus. Fury must be active when the hit lands.'])
  const arrow = stats.powers.find(power => power.shape === 'arrow')
  const burn = arrow && player && fireArrowBurn(arrow, materialFor(materialId.wood), army.abilities.has('fireArrows'))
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

export function buildingEffectivenessRow(material: MaterialCombat, attacker: Race): Row {
  const attacks = unitCatalogs[attacker].order.flatMap(({ powers }) => powers.filter(power => power.shape !== 'heal'))
  const effective = new Set<string>()
  for (const attack of attacks) {
    if (!resolveDamage(attack, material, {})) continue
    effective.add(attack.shape === 'arrow' ? attack.profile === 'bolt' ? 'heavy bolts' : 'arrows'
      : attack.profile === 'siege' ? 'siege attacks' : 'melee attacks')
  }
  const direct = effective.size ? 'Direct damage from ' + [...effective].join(', ') + '.' : 'Direct attacks are resisted.'
  const ignition = attacks.some(attack => fireArrowBurn(attack, material, true)) ? ' Learned Fire Arrows can ignite it.' : ''
  return ['Effective attacks', direct + ignition]
}
