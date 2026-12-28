import type { Material } from './content/buildings.ts'
import { defenderUnit } from './content/creatures.ts'
import { bodyClass, fireArrowBurn, resolveDamage, type BodyClass, type DamageModifiers } from './content/matchups.ts'
import { races } from './content/races.ts'
import { unitFor, unitOrder, type Power, type UnitId } from './content/units.ts'
import { trainUnit, type armyFor } from './progression.ts'
import { siteMaterial, type Level } from './world.ts'

const objectiveList = new Intl.ListFormat('en', { type: 'disjunction' })

export function readinessWarning(level: Level, army: ReturnType<typeof armyFor>): string {
  const { playerRace, roster, abilities, upgrades, spells } = army
  const troops = roster.map(id => trainUnit(playerRace, id, upgrades))
  // Last Blast can bypass material and body resistance if an infantry unit falls nearby.
  if (abilities.has('lastBlast') && troops.some(({ line }) => line === 'infantry')) return ''

  const damage: DamageModifiers = {
    siegecraft: abilities.has('siegecraft'), deadeye: abilities.has('deadeye'), fury: spells.has('fury'),
  }
  const fire = abilities.has('fireArrows')
  const objectives = new Map<Material | BodyClass, string>()
  const names = races[level.race].buildings
  const sites = [...level.buildings, ...level.towers]
  sites.forEach(({ kind, maxHp }, index) => {
    const material = siteMaterial(level, index)
    const name = names[kind ?? (index < level.buildings.length ? 'keep' : 'bombard')]
    if (maxHp > 0 && !objectives.has(material)) objectives.set(material, `${material} ${name}`)
  })
  for (const { reserveFor, creature } of level.guards) {
    if (reserveFor !== undefined || creature.body.maxHp <= 0) continue
    const spec = defenderUnit(creature, level.race)
    const armor = bodyClass(spec.body)
    if (!objectives.has(armor)) objectives.set(armor, `${armor} ${spec.name}`)
  }

  const missing = new Map<UnitId | undefined, string[]>()
  for (const [target, name] of objectives) {
    const canDamage = (power: Power) => power.shape !== 'heal' &&
      (resolveDamage(power, target, damage) > 0 || fireArrowBurn(power, target, fire) !== undefined)
    if (troops.some(spec => canDamage(spec.powers[0]))) continue
    const recruit = unitOrder.find(id => canDamage(unitFor(playerRace, id).powers[0]))
    missing.set(recruit, [...(missing.get(recruit) ?? []), `the ${name}`])
  }
  return Array.from(missing, ([recruit, names]) =>
    `Your army can’t damage ${objectiveList.format(names)}.` +
    (recruit === undefined ? '' : ` Recruit ${unitFor(playerRace, recruit).name}.`)).join(' ')
}
