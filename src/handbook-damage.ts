import * as text from './locale/en/handbook.ts'
import * as facts from './locale/en/handbook-facts.ts'
import { materialFor, materialId, materialRecipes, type MaterialCombat } from './content/materials.ts'
import { demolitionTroopSplash, materialBurn, resolveDamage, resolveGarrisonDamage, type DamageTarget } from './content/matchups.ts'
import { unitCatalogs, unitFor } from './content/units.ts'
import { role } from './content/combat-roles.ts'
import type { UnitEntry } from './handbook-units.ts'
import type { FactIcon } from './handbook-icons.ts'
import { rank, type Ranks } from './content/training.ts'
import { reachesAir } from './simulation/powers.ts'
import { stepMs } from './world-core.ts'

export type Row = readonly [icon: FactIcon, label: string, value: string, hint?: string, tone?: 'yes' | 'no']

function damage(icon: FactIcon, label: string, amount: number, hint: string): Row {
  return [icon, label, amount ? text.health(amount) : facts.blocked, hint, amount ? 'yes' : 'no']
}

export function troopTargets(ground: boolean, air: boolean): Row[] {
  return [
    ['ground', facts.ground, ground ? facts.hit : facts.miss, facts.groundTip, ground ? 'yes' : 'no'],
    ['air', facts.air, air ? facts.hit : facts.miss, facts.airTip, air ? 'yes' : 'no'],
  ]
}

export function contextualDamageRows({ side, stats, race, id }: UnitEntry, upgrades: Ranks): Row[] {
  const player = side === 'player'
  const { combatRole } = unitFor(race, id)
  const rows: Row[] = []
  for (const [index, power] of stats.powers.entries()) {
    if (power.shape === 'heal') continue
    const hit = (target: DamageTarget) => resolveDamage(power, target, combatRole, player ? upgrades : undefined)
    const hint = combatRole === role.lord ? text.fireCone : text.beforeShields
    if (stats.powers.length > 1) rows.push(['target', text.powerDamage(index + 1), hint])
    const blast = player && combatRole === role.demolition
    const pitch = player && combatRole === role.catapult && rank(upgrades, 'humans.flier.burningShots') > 0
    const targets = troopTargets(hit('light') > 0 && !blast, reachesAir(power, stats.movement))
    if (blast) targets[0] = ['ground', facts.ground, facts.splash, text.troopSplash, 'yes']
    if (pitch) targets[0] = ['ground', facts.ground, facts.burn, facts.pitchTip, 'yes']
    rows.push(...targets)
    if (blast) {
      rows.push(damage('sweep', text.troopSplash, demolitionTroopSplash(power.damage), hint))
    } else if (hit('light') || hit('armored')) {
      rows.push(damage('light', text.light, hit('light'), facts.comparison(facts.lightTip, hint)),
        damage('armor', facts.armor, hit('armored'), facts.comparison(facts.armorTip, hint)))
    }
    if (!player) continue
    const fire = combatRole === role.lord || combatRole === role.archer && rank(upgrades, 'humans.archer.fireArrows') > 0
    for (const recipe of materialRecipes) {
      const material = materialFor(materialId[recipe])
      const burn = fire && materialBurn(material)
      const label = text.buildingMaterial(recipe)
      rows.push(burn && !hit(material) ? ['wood', label, facts.burn, facts.fireTip, 'yes']
        : damage(recipe, label, hit(material), hint))
    }
    for (const recipe of materialRecipes) {
      rows.push(damage(recipe, text.wallMaterial(recipe), hit({ wall: materialFor(materialId[recipe]) }), facts.wallTip))
    }
    const burn = fire && materialBurn(materialFor(materialId.wood))
    if (burn) {
      const pulses = burn.duration / burn.interval
      const seconds = (burn.interval * stepMs / 1000).toFixed(2)
      rows.push(['fire', text.ignition, facts.fireDamage(text.health(burn.damage), pulses),
        text.burnDescription(text.health(burn.damage), burn.interval, seconds, pulses), 'yes'])
    }
  }
  return rows
}

export function garrisonDamageRows(): Row[] {
  return [
    ...troopTargets(true, true),
    damage('light', text.lightAttackers, resolveGarrisonDamage('light'), text.garrisonDamagePerArrow),
    damage('armor', text.armoredAttackers, resolveGarrisonDamage('armored'), text.garrisonDamagePerArrow),
  ]
}

export function buildingEffectiveness(target: MaterialCombat | { wall: MaterialCombat }): Row[] {
  const effective = new Set<FactIcon>()
  for (const catalog of Object.values(unitCatalogs)) for (const unit of catalog.order) {
    for (const attack of unit.powers) {
      if (attack.shape === 'heal' || !resolveDamage(attack, target)) continue
      effective.add(unit.art === 'legendary' ? 'star' : unit.line === 'engineer' ? 'siege'
        : attack.shape === 'arrow' ? 'bow' : 'sword')
    }
  }
  const wall = 'wall' in target
  const attacks = [
    ['sword', facts.melee, effective.has('sword') ? facts.woodTip : facts.stoneTip],
    ['bow', facts.arrows, wall ? facts.wallArrowTip : facts.arrowTip],
    ['siege', wall ? facts.battering : facts.siege, wall ? facts.breachTip : facts.attacks],
    ['star', facts.colossi, facts.colossiTip],
  ] as const
  return attacks.map(([icon, label, tip]): Row => [icon, label, effective.has(icon) ? facts.effective : facts.resists,
    tip, effective.has(icon) ? 'yes' : 'no'])
}
