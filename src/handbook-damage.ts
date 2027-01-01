import * as text from './locale/en/handbook.ts'
import { materialFor, materialId, type MaterialCombat, type MaterialRecipe } from './content/materials.ts'
import { demolitionTroopSplash, materialBurn, resolveDamage, resolveGarrisonDamage, type DamageTarget } from './content/matchups.ts'
import { unitCatalogs, unitFor, type Attack } from './content/units.ts'
import { role } from './content/combat-roles.ts'
import type { ContextualDamageRows } from './handbook.ts'
import { rank } from './content/training.ts'
import { stepMs } from './world.ts'

export type Row = readonly [label: string, value: string]

const hp = (damage: number) => damage ? text.health(damage) : text.immune

export const contextualDamageRows: ContextualDamageRows = ({ side, stats, race, id }, { army }) => {
  const player = side === 'player'
  const { combatRole } = unitFor(race, id)
  const hit = (attack: Attack, target: DamageTarget) => hp(resolveDamage(attack, target, combatRole, player ? army.upgrades : undefined))
  const rows: Row[] = []
  for (const [index, power] of stats.powers.entries()) {
    if (power.shape === 'heal') continue
    const label = stats.powers.length > 1 ? text.powerDamage(index + 1) : text.damagePerTarget
    rows.push([label, combatRole === role.lord ? text.fireCone : text.beforeShields])
    if (player && combatRole === role.demolition) {
      rows.push([text.troopSplash, hp(demolitionTroopSplash(power.damage))])
    } else {
      rows.push([player ? text.lightDefenders : text.lightAttackers, hit(power, 'light')],
        [player ? text.armoredDefenders : text.armoredAttackers, hit(power, 'armored')])
    }
    if (!player) continue
    for (const recipe of Object.keys(materialId) as MaterialRecipe[]) {
      rows.push([text.buildingMaterial(recipe), hit(power, materialFor(materialId[recipe]))])
    }
    if ('wallDamage' in power && power.wallDamage > 0) {
      for (const recipe of Object.keys(materialId) as MaterialRecipe[]) {
        rows.push([text.wallMaterial(recipe), hit(power, { wall: materialFor(materialId[recipe]) })])
      }
    } else rows.push([text.walls, text.cannotStrikeWalls])
  }

  const fire = combatRole === role.lord || combatRole === role.archer && rank(army.upgrades, 'humans.archer.fireArrows') > 0
  const burn = player && fire && materialBurn(materialFor(materialId.wood))
  if (burn) {
    const seconds = (burn.interval * stepMs / 1000).toFixed(2)
    rows.push([text.ignition,
      text.burnDescription(hp(burn.damage), burn.interval, seconds, burn.duration / burn.interval)])
  }
  return rows
}

export function garrisonDamageRows(): Row[] {
  return [
    [text.garrisonDamagePerArrow, text.beforeShields],
    [text.lightAttackers, hp(resolveGarrisonDamage('light'))],
    [text.armoredAttackers, hp(resolveGarrisonDamage('armored'))],
  ]
}

export function buildingEffectivenessRow(material: MaterialCombat): Row {
  const effective = new Set<'colossi' | 'siege' | 'arrows' | 'melee'>()
  for (const catalog of Object.values(unitCatalogs)) for (const unit of catalog.order) {
    for (const attack of unit.powers) {
      if (attack.shape === 'heal' || !resolveDamage(attack, material)) continue
      effective.add(unit.art === 'legendary' ? 'colossi' : unit.line === 'engineer' ? 'siege'
        : attack.shape === 'arrow' ? 'arrows' : 'melee')
    }
  }
  return [text.effectiveAttacks, text.attackDescription([...effective], !!material.ignition)]
}
