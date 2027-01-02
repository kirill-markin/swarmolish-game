import * as text from './locale/en/handbook.ts'
import * as facts from './locale/en/handbook-facts.ts'
import { canBreach } from './content/battle-rules.ts'
import { armor, remainingArmor } from './content/armor.ts'
import { materialFor, materialId, materialRecipes } from './content/materials.ts'
import { demolitionTroopSplash, materialBurn, resolveDamage, resolveGarrisonDamage, type DamageTarget } from './content/matchups.ts'
import { unitCatalogs, unitFor, type Attack } from './content/units.ts'
import { role } from './content/combat-roles.ts'
import type { UnitEntry } from './handbook-units.ts'
import type { FactIcon } from './handbook-icons.ts'
import { rank, type Ranks } from './content/training.ts'
import { reachesAir } from './simulation/powers.ts'
import { stepMs } from './world-core.ts'

export type Row = readonly [icon: FactIcon, label: string, value: string, hint?: string, tone?: 'yes' | 'no']

export function armorRow(value: number): Row {
  return ['armor', facts.armor, text.number(value), facts.armorTip]
}

function damage(icon: FactIcon, label: string, amount: number, hint: string): Row {
  return [icon, label, amount ? text.health(amount) : facts.blocked, hint, amount ? 'yes' : 'no']
}

function troopDamageRows(unarmored: number, armored: number, hint: string, armoredHint: string): Row[] {
  return [
    damage('light', facts.targetArmor(facts.troop, armor.unarmored), unarmored, hint),
    damage('armor', facts.targetArmor(facts.troop, armor.armored), armored, armoredHint),
  ]
}

export function troopTargets(ground: boolean, air: boolean): Row[] {
  return [
    ['ground', facts.ground, ground ? facts.hit : facts.miss, facts.groundTip, ground ? 'yes' : 'no'],
    ['air', facts.air, air ? facts.hit : facts.miss, facts.airTip, air ? 'yes' : 'no'],
  ]
}

function explainArmor(power: Attack, defense: number, amount: number): string {
  const left = remainingArmor(defense, power.penetration)
  if (!left) return facts.pierced
  return facts.reduced(power.penetration, left, amount)
}

function structureRows(power: Attack, hit: (target: DamageTarget) => number, fire: boolean, hint: string) {
  const hits: Row[] = []
  const examples: Row[] = []
  const breach = canBreach(power)
  const materials: string[] = []
  for (const recipe of materialRecipes) {
    const material = materialFor(materialId[recipe])
    const name = text.materialNames[recipe]
    const base = hit({ material, armor: armor.unarmored })
    if (!base) {
      const blocked = (label: string): Row => fire && material.ignition
        ? [recipe, label, facts.burn, facts.fireTip, 'yes']
        : damage(recipe, label, 0, facts.materialBlocked(name))
      hits.push(blocked(name))
      examples.push(blocked(fire && material.ignition ? facts.burnTargets : facts.structures(name)))
      continue
    }
    hits.push(damage(recipe, name, base, hint))
    const label = (kind: 'building' | 'keep' | 'gate' | 'wall', defense: number) =>
      facts.targetArmor(text.structureMaterial(recipe, kind), defense)
    const keep = hit({ material, armor: armor.armored })
    examples.push(damage(recipe, label('building', armor.unarmored), base, facts.materialHit(base, power.damage)),
      damage(recipe, label('keep', armor.armored), keep, explainArmor(power, armor.armored, keep)))
    if (!breach) continue
    materials.push(name)
    const gate = hit({ wall: material, armor: armor.gate })
    const wall = hit({ wall: material, armor: armor.wall })
    const explainBreach = (defense: number, amount: number) => {
      const reason = explainArmor(power, defense, amount)
      return amount > hit({ material, armor: defense }) ? facts.breachBonus(reason) : reason
    }
    const gateReason = explainBreach(armor.gate, gate)
    const wallReason = explainBreach(armor.wall, wall)
    if (gate === wall && gateReason === wallReason) {
      examples.push(damage(recipe, facts.gateAndWall(name, armor.gate, armor.wall), gate, gateReason))
    } else {
      examples.push(damage(recipe, label('gate', armor.gate), gate, gateReason),
        damage(recipe, label('wall', armor.wall), wall, wallReason))
    }
  }
  hits.push(['wall', facts.breach, materials.length ? facts.breachMaterials(materials) : text.none,
    undefined, materials.length ? 'yes' : 'no'])
  return { hits, examples }
}

export function contextualDamageRows({ side, stats, race, id }: UnitEntry, upgrades: Ranks) {
  const player = side === 'player'
  const { combatRole } = unitFor(race, id)
  const hits: Row[] = []
  const examples: Row[] = []
  for (const [index, power] of stats.powers.entries()) {
    if (power.shape === 'heal') continue
    const hit = (target: DamageTarget) => resolveDamage(power, target, combatRole, player ? upgrades : undefined)
    const hint = combatRole === role.lord ? text.fireCone : text.beforeShields
    if (stats.powers.length > 1) {
      const heading: Row = ['target', text.powerDamage(index + 1), hint]
      hits.push(heading)
      examples.push(heading)
    }
    const blast = player && combatRole === role.demolition
    const pitch = player && combatRole === role.catapult && rank(upgrades, 'humans.flier.burningShots') > 0
    const unarmored = hit(armor.unarmored), armored = hit(armor.armored)
    const targets = troopTargets(unarmored > 0 && !blast, reachesAir(power, stats.movement))
    if (blast) targets[0] = ['ground', facts.ground, facts.splash, undefined, 'yes']
    if (pitch) targets[0] = ['ground', facts.ground, facts.burn, facts.pitchTip, 'yes']
    hits.push(...targets)
    if (blast) {
      hits.push(damage('sweep', text.troopSplash, demolitionTroopSplash(power.damage), hint))
    } else if (unarmored || armored) {
      const reason = explainArmor(power, armor.armored, armored)
      examples.push(...troopDamageRows(unarmored, armored, facts.noArmor, armored > unarmored ? facts.armorBonus(reason) : reason))
    }
    if (!player) continue
    const fire = combatRole === role.lord || combatRole === role.archer && rank(upgrades, 'humans.archer.fireArrows') > 0
    const buildings = structureRows(power, hit, fire, hint)
    hits.push(...buildings.hits)
    examples.push(...buildings.examples)
    const burn = fire && materialBurn(materialFor(materialId.wood))
    if (burn) {
      const pulses = burn.duration / burn.interval
      const seconds = (burn.interval * stepMs / 1000).toFixed(2)
      hits.push(['fire', text.ignition, facts.fireDamage(text.health(burn.damage), pulses),
        text.burnDescription(text.health(burn.damage), burn.interval, seconds, pulses), 'yes'])
    }
  }
  return { hits, examples }
}

export function garrisonDamageRows(): Row[] {
  return [
    ...troopTargets(true, true),
    ...troopDamageRows(resolveGarrisonDamage(armor.unarmored), resolveGarrisonDamage(armor.armored),
      text.garrisonDamagePerArrow, text.garrisonDamagePerArrow),
  ]
}

export function buildingEffectiveness(target: Exclude<DamageTarget, number>): Row[] {
  const effective = new Set<FactIcon>()
  for (const catalog of Object.values(unitCatalogs)) for (const unit of catalog.order) {
    for (const attack of unit.powers) {
      if (attack.shape === 'heal' || !resolveDamage(attack, target, unit.combatRole)) continue
      effective.add(unit.art === 'legendary' ? 'star' : unit.line === 'engineer' ? 'siege'
        : attack.shape === 'arrow' ? 'bow' : 'sword')
    }
  }
  const wall = 'wall' in target
  const attacks = [
    ['sword', facts.melee, effective.has('sword') ? facts.woodTip : facts.stoneTip],
    ['bow', facts.arrows, wall ? facts.wallArrowTip : facts.arrowTip],
    ['siege', wall ? facts.battering : facts.siege, wall ? facts.breachTip : undefined],
    ['star', facts.colossi, facts.colossiTip],
  ] as const
  return attacks.map(([icon, label, tip]): Row => [icon, label, effective.has(icon) ? facts.effective : facts.resists,
    tip, effective.has(icon) ? 'yes' : 'no'])
}
