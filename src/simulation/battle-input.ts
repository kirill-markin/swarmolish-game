import { reserveTrainingTicks, standingRecruitAt, type Garrison, type OutpostSpec, type SiteTactic } from '../content/buildings.ts'
import { faction, infantry, troop, type BattleUnit, type SettlementUnit } from '../content/creatures.ts'
import { materialFor, type MaterialCombat } from '../content/materials.ts'
import { armyUnit, unitCatalogs, type UnitCatalog, type UnitContentId, type UnitSlot } from '../content/units.ts'
import { isClearing } from './worker-protocol.ts'
import { rank } from '../content/training.ts'
import { trainUnit } from '../progression.ts'
import { fortMaterial, fortSpec, siteFootprint, siteMaterial, siteSpec, producerAt, type GuardHome, type Level } from '../world.ts'

type SiteRules = Readonly<{ contentId: number, name: string, radius: number, height: number, material: MaterialCombat, garrison?: Garrison, tactic?: SiteTactic }>
type TowerRules = Pick<OutpostSpec, 'name' | 'support' | 'bombard'> & Readonly<{
  recruitTicks?: number
  standing: boolean
}>

type Identified = Readonly<{ contentId: UnitContentId }>
type Players = Partial<Record<UnitSlot, BattleUnit & Identified>>

function identified(creature: SettlementUnit): creature is SettlementUnit & Identified {
  return 'contentId' in creature && typeof creature.contentId === 'number'
}

export type BattleInput = Omit<Level, 'reserveTicks' | 'guards'> & UnitCatalog['opening'] & Readonly<{
  guards: readonly (GuardHome & { template?: number })[]
  roaming?: boolean
  sites: readonly SiteRules[]
  towerRules: readonly TowerRules[]
  cityMaterial?: MaterialCombat
  wardMaterial?: MaterialCombat
  outworkMaterial?: MaterialCombat
  rampart?: Pick<SiteRules, 'height' | 'garrison' | 'material'>
  unitSpecs: Readonly<{ player: Readonly<Players>, settlement: readonly (SettlementUnit & Identified)[] }>
  troop: typeof troop
  legacyInfantry: Readonly<{ trigger: number, speed: number }>
}>

export function resolveBattleInput(level: Level, catalog: UnitCatalog, slots: readonly UnitSlot[]): BattleInput {
  function combatMaterial(id: number): MaterialCombat {
    const { ignition, resistance } = materialFor(id)
    return { ignition, resistance }
  }

  const playerRace = level.playerRace ?? 'humans'
  if (catalog.race !== playerRace) throw new RangeError(`Cannot deploy ${catalog.race} units for ${playerRace}`)
  const player: Players = {}
  for (const id of slots) {
    const { race, slot } = armyUnit(playerRace, id)
    const spec = (race === playerRace ? catalog : unitCatalogs[race]).bySlot.get(slot)
    if (!spec) throw new RangeError(`The battle roster has an unknown ${race} unit slot ${slot}`)
    const stats = trainUnit(spec, level.upgrades)
    const summonLimit = spec.summonLimits?.[(level.unitRanks?.[id] ?? 1) - 1]
    const reinforced = race === 'humans' && (
      spec.art === 'infantry' && rank(level.upgrades, 'humans.infantry.coverWidth') > 0 ||
      spec.art === 'engineer' && rank(level.upgrades, 'humans.engineer.roof') > 0)
    player[id] = { ...stats, id, race, faction: faction.player, summonLimit, reinforced }
  }
  if (level.roster?.some(id => !player[id])) throw new RangeError(`The battle roster has an unresolved ${playerRace} unit slot`)
  const race = level.race ?? 'humans'
  const settlement = level.guards.map(({ creature }) => {
    if (!identified(creature)) throw new RangeError('Guard has no content ID')
    return isClearing(level)
      ? { ...creature, behavior: { ...creature.behavior, aggro: 800, leash: 1200 } }
      : creature
  })
  const sites = [...level.buildings, ...level.towers].map((building, index) => {
    const spec = siteSpec(level, index)
    const { radius, height } = siteFootprint(building, spec)
    return {
      contentId: spec.contentId, name: spec.name, radius, height, material: combatMaterial(siteMaterial(level, index)), tactic: spec.tactic,
      garrison: building.buildingId !== undefined && !('garrison' in building) ? spec.garrison : building.garrison,
    }
  })
  const { reserveTicks, ...battle } = level
  const towerRules = Array.from({ length: sites.length }, (_, index) => {
    const spec = producerAt(level, index)
    return {
      name: spec.name, support: 'support' in spec ? spec.support : undefined, bombard: 'bombard' in spec ? spec.bombard : undefined,
      recruitTicks: reserveTrainingTicks(spec, reserveTicks?.[index]),
      standing: !reserveTicks && standingRecruitAt(spec, level.number, race) !== undefined,
    }
  })
  const { fort } = level
  let rampart: BattleInput['rampart']
  if (fort) {
    const spec = fortSpec(race, fort, 'rampart')
    fortSpec(race, fort, 'gate')
    rampart = { height: spec.height, material: combatMaterial(fortMaterial(race, fort, 'rampart')), garrison: fort.buildingIds !== undefined && !('garrison' in fort) ? spec.garrison : fort.garrison }
  }
  return {
    ...battle, ...catalog.opening, sites, towerRules, rampart, cityMaterial: level.cityWall && combatMaterial(level.cityWall.material),
    wardMaterial: level.cityWall?.ward && combatMaterial(level.cityWall.ward.material),
    outworkMaterial: level.cityWall?.outwork && combatMaterial(level.cityWall.outwork.material),
    unitSpecs: { player, settlement },
    troop,
    legacyInfantry: { trigger: infantry.attacks[0].trigger, speed: infantry.body.speed },
  }
}
