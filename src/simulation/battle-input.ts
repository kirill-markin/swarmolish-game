import { reserveTrainingTicks, standingRecruitAt, type Garrison, type OutpostSpec } from '../content/buildings.ts'
import { defenderUnit, faction, infantry, troop, type BattleUnit } from '../content/creatures.ts'
import type { MaterialId } from '../content/materials.ts'
import type { UnitCatalog, UnitSlot } from '../content/units.ts'
import { baseRanks, blockPercent, trainUnit } from '../progression.ts'
import { fortSpec, siteFootprint, siteMaterial, siteSpec, towerSpec, type GameSnapshot, type Level } from '../world.ts'

type SiteRules = Readonly<{ radius: number, height: number, material: MaterialId, garrison?: Garrison }>
type TowerRules = Pick<OutpostSpec, 'name' | 'support' | 'bombard'> & Readonly<{
  recruitTicks?: number
  standing: boolean
}>

export type BattleInput = Omit<Level, 'reserveTicks'> & UnitCatalog['opening'] & Readonly<{
  sites: readonly SiteRules[]
  towerRules: readonly TowerRules[]
  rampart?: Pick<SiteRules, 'height' | 'garrison'>
  unitSpecs: NonNullable<GameSnapshot['unitSpecs']>
  infantryLine: ReadonlySet<UnitSlot>
  block: number
  troop: typeof troop
  legacyInfantry: Readonly<{ trigger: number, speed: number }>
}>

export function resolveBattleInput(level: Level, catalog: UnitCatalog, slots: readonly UnitSlot[]): BattleInput {
  const ranks = level.upgrades ?? baseRanks
  const playerRace = level.playerRace ?? 'humans'
  if (catalog.race !== playerRace) throw new RangeError(`Cannot deploy ${catalog.race} units for ${playerRace}`)
  const infantryLine = new Set<UnitSlot>()
  const player: Partial<Record<UnitSlot, BattleUnit>> = {}
  for (const id of slots) {
    const spec = catalog.bySlot.get(id)
    if (!spec) throw new RangeError(`The battle roster has an unknown ${playerRace} unit slot ${id}`)
    if (spec.line === 'infantry') infantryLine.add(id)
    const stats = level.playerRace || id === troop.infantry || id === troop.archer ? trainUnit(spec, ranks) : spec
    player[id] = { ...stats, id, race: playerRace, faction: faction.player }
  }
  if (level.roster?.some(id => !player[id])) throw new RangeError(`The battle roster has an unresolved ${playerRace} unit slot`)
  const race = level.race ?? 'humans'
  const settlement = level.guards.map(({ creature }) => defenderUnit(creature, race))
  const sites = [...level.buildings, ...level.towers].map((building, index) => {
    const spec = siteSpec(level, index)
    const { radius, height } = siteFootprint(building, spec)
    return {
      radius, height, material: siteMaterial(level, index),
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
    rampart = { height: spec.height, garrison: fort.buildingIds !== undefined && !('garrison' in fort) ? spec.garrison : fort.garrison }
  }
  return {
    ...battle, ...catalog.opening, sites, towerRules, rampart, unitSpecs: { player, settlement },
    infantryLine, block: blockPercent(ranks.shields), troop,
    legacyInfantry: { trigger: infantry.attacks[0].trigger, speed: infantry.body.speed },
  }
}
