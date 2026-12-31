import type { CampaignProgress } from './campaign-codec.ts'
import { lastBlast } from './content/battle-rules.ts'
import { defenderUnit } from './content/creatures.ts'
import { materialFor, type MaterialId } from './content/materials.ts'
import { bodyClass, fireArrowBurn, resolveDamage, type BodyClass, type DamageModifiers, type DamageTarget } from './content/matchups.ts'
import { armyUnitFor, unitCatalogs, unitFor, type Power, type UnitSlot } from './content/units.ts'
import { fortGeometry } from './fort.ts'
import { armyFor, plans, siegeSpecialist } from './progression.ts'
import { fortSpec, siteFootprint, siteMaterial, siteSpec, type Level, type Point } from './world.ts'

const objectiveList = new Intl.ListFormat('en', { type: 'disjunction' })

type Army = ReturnType<typeof armyFor>

function attackCoverage({ playerRace, roster, abilities, spells }: Army) {
  const troops = roster.map(id => armyUnitFor(playerRace, id))
  const modifiers: DamageModifiers = {
    siegecraft: abilities.has('siegecraft'), deadeye: abilities.has('deadeye'), fury: spells.has('fury'),
  }
  const fire = abilities.has('fireArrows')
  function damages(power: Power, target: DamageTarget): boolean {
    return power.shape !== 'heal' && (resolveDamage(power, target, modifiers) > 0 || fireArrowBurn(power, target, fire) !== undefined)
  }
  return { troops, damages }
}

export function restoredSiegeRecruit(level: Level, { race, rewards }: CampaignProgress) {
  if (!race) return
  const catalog = unitCatalogs[race]
  const specialist = siegeSpecialist(catalog)
  if (!specialist) return
  const { troops, damages } = attackCoverage(armyFor(plans[race], rewards))
  const sites = [...level.buildings, ...level.towers]
  const needsSiege = sites.some(({ maxHp }, index) => {
    const material = materialFor(siteMaterial(level, index))
    return maxHp > 0 && (material.resistance === 'brick' || material.resistance === 'stone')
      && !troops.some(spec => spec.powers.some(power => damages(power, material)))
      && specialist.powers.some(power => damages(power, material))
  })
  if (needsSiege) return { kind: 'unit', troop: specialist.slot } as const
}

export function readinessWarning(level: Level, army: Army): string {
  const { playerRace, abilities } = army
  const { troops, damages } = attackCoverage(army)
  const sites = [...level.buildings, ...level.towers]
  const guards = level.guards.map(({ creature }) => defenderUnit(creature, level.race))
  const infantry = abilities.has('lastBlast') ? troops.filter(spec => spec.line === 'infantry') : []
  const missing = new Map<UnitSlot | undefined, string[]>()
  const warned = new Set<MaterialId | BodyClass>()
  const { fort } = level

  // Approximate where a defender can cause a blast using firing ranges and guard posts.
  function blastCanReach(target: Point, size: number): boolean {
    if (!infantry.length) return false
    const reach = size + lastBlast.radius
    const smallestInfantry = Math.min(...infantry.map(troop => troop.body.radius))
    const distance = (point: Point) => Math.hypot(point.x - target.x, point.y - target.y)
    if (sites.some((site, index) => {
      if (site.maxHp <= 0) return false
      const spec = siteSpec(level, index)
      const garrison = site.buildingId !== undefined && !('garrison' in site) ? spec.garrison : site.garrison
      const gap = distance(site)
      const clearance = siteFootprint(site, spec).radius + smallestInfantry
      if (garrison && gap <= garrison.range + reach && garrison.range >= clearance) return true
      const battery = 'bombard' in spec ? spec.bombard : undefined
      if (!battery || battery.damage <= 0) return false
      const minimum = Math.max(battery.minRange, clearance)
      return battery.range >= minimum && gap <= battery.range + reach + battery.blastRadius
        && gap + reach + battery.blastRadius >= minimum
    })) return true
    if (fort && fort.maxHp > 0 && level.buildings[fort.keep].maxHp > 0) {
      const spec = fortSpec(level.race, fort, 'rampart')
      const garrison = fort.buildingIds !== undefined && !('garrison' in fort) ? spec.garrison : fort.garrison
      const clearance = fortGeometry(fort).thickness / 2 + smallestInfantry
      if (garrison && garrison.range >= clearance
        && fort.walls.some(wall => distance(wall) <= garrison.range + reach)) return true
    }
    return level.guards.some((home, index) => {
      const { reserveFor } = home
      const { body, behavior, powers } = guards[index]
      if (body.maxHp <= 0 || (reserveFor !== undefined && !(level.towers[reserveFor]?.maxHp > 0))) return false
      const gap = distance(home)
      return powers.some(power => {
        if (power.shape === 'heal') return false
        const range = power.shape === 'forwardCircle' ? (power.offset ?? power.areaRadius) + power.areaRadius
          : body.radius + power.trigger
        return infantry.some(troop => gap <= reach + behavior.leash + troop.body.radius + range
          && resolveDamage(power, bodyClass(troop.body), {}) > 0)
      })
    })
  }

  function check(target: MaterialId | BodyClass, objective: Point, size: number, name: string) {
    if (warned.has(target)) return
    const surface = typeof target === 'number' ? materialFor(target) : target
    const canDamage = (power: Power) => damages(power, surface)
    if (troops.some(spec => spec.powers.some(canDamage)) || blastCanReach(objective, size)) return
    warned.add(target)
    const recruit = unitCatalogs[playerRace].order.find(spec => spec.powers.some(canDamage))?.slot
    missing.set(recruit, [...(missing.get(recruit) ?? []), `the ${name}`])
  }
  sites.forEach((site, index) => {
    if (site.maxHp <= 0) return
    const material = siteMaterial(level, index)
    const spec = siteSpec(level, index)
    check(material, site, siteFootprint(site, spec).radius, `${materialFor(material).art} ${spec.name}`)
  })
  level.guards.forEach((home, index) => {
    const { body, name } = guards[index]
    if (home.reserveFor !== undefined || body.maxHp <= 0) return
    const armor = bodyClass(body)
    check(armor, home, body.radius, `${armor} ${name}`)
  })

  return Array.from(missing, ([recruit, names]) =>
    `Your army can’t damage ${objectiveList.format(names)}.` +
    (recruit === undefined ? '' : ` Recruit ${unitFor(playerRace, recruit).name}.`)).join(' ')
}
