import { materialFor, materialId, materialNames, type MaterialCombat, type MaterialRecipe } from './content/materials.ts'
import { materialBurn, resolveDamage, resolveGarrisonDamage, type DamageTarget } from './content/matchups.ts'
import type { Race } from './content/races.ts'
import { unitCatalogs, unitFor, type Attack } from './content/units.ts'
import { role } from './content/combat-roles.ts'
import type { ContextualDamageRows } from './handbook.ts'
import { rank } from './content/training.ts'
import { stepMs } from './world.ts'

export type Row = readonly [label: string, value: string]

const hp = (damage: number) => damage ? `${damage} HP` : '0 HP · Immune'

export const contextualDamageRows: ContextualDamageRows = ({ side, stats, race, id }, { army }) => {
  const player = side === 'player'
  const { art, combatRole } = unitFor(race, id)
  const hit = (attack: Attack, target: DamageTarget) => hp(resolveDamage(attack, target))
  const opponents = player ? 'defenders' : 'attackers'
  const rows: Row[] = []
  for (const [index, power] of stats.powers.entries()) {
    if (power.shape === 'heal') continue
    const label = stats.powers.length > 1 ? `Power ${index + 1} damage per target` : 'Direct damage per target'
    rows.push([label, combatRole === role.lord ? 'Full fire cone, excluding the initial quake.'
      : 'Before shields, remaining HP caps and situational effects.'],
      [`Light ${opponents}`, hit(power, 'light')],
      [`Armored ${opponents}`, hit(power, 'armored')])
    if (!player) continue
    for (const recipe of Object.keys(materialId) as MaterialRecipe[]) {
      rows.push([`${materialNames[recipe]} building`, hit(power, materialFor(materialId[recipe]))])
    }
    if ('wallDamage' in power && power.wallDamage > 0) {
      for (const recipe of Object.keys(materialId) as MaterialRecipe[]) {
        rows.push([`${materialNames[recipe]} wall`, hit(power, { wall: materialFor(materialId[recipe]) })])
      }
    } else rows.push(['Walls', 'Cannot strike walls'])
  }

  const fire = combatRole === role.lord || ['fireArrows', 'burningShots', 'torches', 'ignite']
    .some(trait => rank(army.upgrades, `${race}.${art}.${trait}`) > 0)
  const burn = player && fire && materialBurn(materialFor(materialId.wood))
  if (burn) {
    const seconds = (burn.interval * stepMs / 1000).toFixed(2)
    rows.push(['Ignition',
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
  const effective = new Set<string>()
  for (const unit of unitCatalogs[attacker].order) {
    for (const attack of unit.powers) {
      if (attack.shape === 'heal' || !resolveDamage(attack, material)) continue
      effective.add(unit.art === 'legendary' ? 'colossi' : unit.line === 'engineer' ? 'siege attacks'
        : attack.shape === 'arrow' ? 'arrows' : 'melee attacks')
    }
  }
  const direct = effective.size ? 'Direct damage from ' + [...effective].join(', ') + '.' : 'Direct attacks are resisted.'
  const ignition = material.ignition ? ' Fire can spread to this building.' : ''
  return ['Effective attacks', direct + ignition]
}
