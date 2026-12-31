import { reserveTrainingTicks, standingRecruitAt, type Garrison, type OutpostSpec, type SiteTactic } from '../content/buildings.ts'
import { defenderUnit, faction, infantry, troop, type BattleUnit } from '../content/creatures.ts'
import { materialFor, type MaterialCombat } from '../content/materials.ts'
import { armyUnit, unitCatalogs, type UnitCatalog, type UnitSlot } from '../content/units.ts'
import { isClearing } from './worker-protocol.ts'
import { baseRanks, blockPercent, trainUnit } from '../progression.ts'
import { fortMaterial, fortSpec, siteFootprint, siteMaterial, siteSpec, towerSpec, type GameSnapshot, type GuardHome, type Level } from '../world.ts'

type SiteRules = Readonly<{ name: string, radius: number, height: number, material: MaterialCombat, garrison?: Garrison, tactic?: SiteTactic }>
type TowerRules = Pick<OutpostSpec, 'name' | 'support' | 'bombard'> & Readonly<{
  recruitTicks?: number
  standing: boolean
}>

export type BattleInput = Omit<Level, 'reserveTicks' | 'guards'> & UnitCatalog['opening'] & Readonly<{
  guards: readonly (GuardHome & { template?: number })[]
  roaming?: boolean
  sites: readonly SiteRules[]
  towerRules: readonly TowerRules[]
  cityMaterial?: MaterialCombat
  wardMaterial?: MaterialCombat
  outworkMaterial?: MaterialCombat
  rampart?: Pick<SiteRules, 'height' | 'garrison' | 'material'>
  unitSpecs: NonNullable<GameSnapshot['unitSpecs']>
  infantryLine: ReadonlySet<UnitSlot>
  block: number
  troop: typeof troop
  legacyInfantry: Readonly<{ trigger: number, speed: number }>
}>

export function resolveBattleInput(level: Level, catalog: UnitCatalog, slots: readonly UnitSlot[]): BattleInput {
  function combatMaterial(id: number): MaterialCombat {
    const { ignition, resistance } = materialFor(id)
    return { ignition, resistance }
  }

  const ranks = level.upgrades ?? baseRanks
  const playerRace = level.playerRace ?? 'humans'
  if (catalog.race !== playerRace) throw new RangeError(`Cannot deploy ${catalog.race} units for ${playerRace}`)
  const infantryLine = new Set<UnitSlot>()
  const player: Partial<Record<UnitSlot, BattleUnit>> = {}
  for (const id of slots) {
    const { race, slot } = armyUnit(playerRace, id)
    const spec = (race === playerRace ? catalog : unitCatalogs[race]).bySlot.get(slot)
    if (!spec) throw new RangeError(`The battle roster has an unknown ${race} unit slot ${slot}`)
    if (spec.line === 'infantry') infantryLine.add(id)
    const stats = level.playerRace || id === troop.infantry || id === troop.archer ? trainUnit(spec, ranks) : spec
    const summonLimit = spec.summonLimits?.[(level.unitRanks?.[id] ?? 1) - 1]
    player[id] = { ...stats, id, race, faction: faction.player, summonLimit }
  }
  if (level.roster?.some(id => !player[id])) throw new RangeError(`The battle roster has an unresolved ${playerRace} unit slot`)
  const race = level.race ?? 'humans'
  const settlement = level.guards.map(({ creature }) => {
    const spec = defenderUnit(creature, race)
    return isClearing(level) ? { ...spec, behavior: { ...spec.behavior, aggro: 800, leash: 1200 } } : spec
  })
  const sites = [...level.buildings, ...level.towers].map((building, index) => {
    const spec = siteSpec(level, index)
    const { radius, height } = siteFootprint(building, spec)
    return {
      name: spec.name, radius, height, material: combatMaterial(siteMaterial(level, index)), tactic: spec.tactic,
      garrison: building.buildingId !== undefined && !('garrison' in building) ? spec.garrison : building.garrison,
    }
  })
  const { reserveTicks, ...battle } = level
  const towerRules = level.towers.map((tower, index) => {
    const spec = towerSpec(race, tower)
    return {
      name: spec.name, support: spec.support, bombard: spec.bombard,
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
    infantryLine, block: blockPercent(ranks.shields), troop,
    legacyInfantry: { trigger: infantry.attacks[0].trigger, speed: infantry.body.speed },
  }
}
