import { reserveTrainingTicks, standingRecruitAt, type Garrison, type OutpostSpec, type SiteTactic } from '../content/buildings.ts'
import { ember, faction, fiery, gilded, infantry, jade, type troop, type BattleUnit, type Equipment, type SettlementUnit } from '../content/creatures.ts'
import type { unitTracks } from '../content/training-ids.ts'
import { materialFor, type MaterialCombat } from '../content/materials.ts'
import type { Biome } from '../content/biomes.ts'
import { races } from '../content/races.ts'
import { armyUnitFor, unitCatalogs, unitFor, type UnitDefinition, type UnitContentId, type UnitSlot } from '../content/units.ts'
import { isClearing } from './worker-protocol.ts'
import { rank } from '../content/training.ts'
import { summonLimit, trainUnit } from '../progression.ts'
import { fortMaterial, fortSpec, siteFootprint, siteMaterial, siteSpec, producerAt, type GuardHome, type Level } from '../world.ts'

// A projectile or a cross-border attack can outlive its source in this district.
const homelands: Record<number, Biome> = {}
for (const catalog of Object.values(unitCatalogs)) {
  for (const unit of catalog.order) if (unit.combatRole) homelands[unit.combatRole] = races[unit.race].homeland
}

type SiteRules = Readonly<{ contentId: number, name: string, radius: number, height: number, armor: number, material: MaterialCombat, garrison?: Garrison, tactic?: SiteTactic }>
type TowerRules = Pick<OutpostSpec, 'name' | 'support' | 'bombard'> & Readonly<{
  recruitTicks?: number
  standing: boolean
}>

type Identified = Readonly<{ contentId: UnitContentId }>
type Players = Partial<Record<UnitSlot, BattleUnit & Identified>>

type Training = typeof unitTracks
const equipmentTracks = {
  humans: {
    worker: ['woodDamage', ember], infantry: ['coverWidth', gilded], archer: ['fireArrows', ember],
    medic: ['secondAlly', jade], fast: ['chargeDamage', fiery], engineer: ['roof', gilded],
    flier: ['burningShots', ember], legendary: ['wings', jade],
  },
  demons: {
    worker: ['backstab', fiery], archer: ['poison', jade], fast: ['leap', fiery],
    infantry: ['sweep', fiery], flier: ['takeoff', fiery], engineer: ['ignite', ember],
    medic: ['feast', fiery], legendary: ['hellfire', ember],
  },
} as const satisfies { [R in keyof Training]: { [A in keyof Training[R]]: readonly [keyof Training[R][A], Equipment] } }

function identified(creature: SettlementUnit): creature is SettlementUnit & Identified {
  return 'contentId' in creature && typeof creature.contentId === 'number'
}

export type BattleInput = Omit<Level, 'reserveTicks' | 'guards'> & Readonly<{
  homelands: Readonly<Record<number, Biome>>
  starter: UnitSlot
  guards: readonly (GuardHome & { template?: number })[]
  roaming?: boolean
  guardianTerritory?: Int32Array
  district?: Pick<Level, 'width' | 'height'>
  sites: readonly SiteRules[]
  towerRules: readonly TowerRules[]
  cityMaterial?: MaterialCombat
  wardMaterial?: MaterialCombat
  outworkMaterial?: MaterialCombat
  rampart?: Pick<SiteRules, 'height' | 'garrison' | 'material' | 'armor'> & Readonly<{ gateArmor: number }>
  unitSpecs: Readonly<{ player: Readonly<Players>, settlement: readonly (SettlementUnit & Identified)[] }>
  legacyBrush?: typeof troop
  legacyInfantry: Readonly<{ trigger: number, speed: number }>
}>

export function resolveBattleInput(level: Level, slots: readonly UnitSlot[]): BattleInput {
  if (!slots.length) throw new RangeError('A battle needs a starting unit')
  return prepareBattle(level, slots, slots[0], armyUnitFor)
}

export function prepareBattle(level: Level, slots: readonly UnitSlot[], starter: UnitSlot, unitAt: (id: UnitSlot) => UnitDefinition): BattleInput {
  function combatMaterial(id: number): MaterialCombat {
    const { ignition, resistance } = materialFor(id)
    return { ignition, resistance }
  }

  function equipment({ race, art }: Pick<BattleUnit, 'race' | 'art'>) {
    const [track, palette] = equipmentTracks[race][art]
    return rank(level.upgrades, `${race}.${art}.${track}`) ? palette : undefined
  }
  const player: Players = {}
  for (const id of slots) {
    const spec = unitAt(id)
    const { race } = spec
    const stats = trainUnit(spec, level.upgrades, level.bonuses)
    const limit = summonLimit(spec, level.unitRanks?.[id] ?? 1, level.bonuses)
    player[id] = { ...stats, id, race, faction: faction.player, summonLimit: limit, equipment: equipment(spec) }
  }
  if (level.roster?.some(id => !player[id])) throw new RangeError('The battle roster has an unresolved unit slot')
  const race = level.race ?? 'humans'
  const settlement = level.guards.map(({ creature, tuning }) => {
    if (!identified(creature)) throw new RangeError('Guard has no content ID')
    if (level.town) {
      const { trained, body } = unitFor(creature.race, creature.id)
      // District guards can have a different starting health from summoned troops.
      const stats = tuning && trained?.health
        ? { ...trained, health: Math.round(tuning.maxHp * trained.health / body.maxHp) }
        : trained
      return { ...trainUnit({ ...creature, trained: stats }, level.upgrades, level.bonuses), equipment: equipment(creature) }
    }
    return isClearing(level)
      ? { ...creature, behavior: { ...creature.behavior, aggro: 800, leash: 1200 } }
      : creature
  })
  const sites = [...level.buildings, ...level.towers].map((building, index) => {
    const spec = siteSpec(level, index)
    const { radius, height } = siteFootprint(building, spec)
    return {
      contentId: spec.contentId, name: spec.name, radius, height, armor: spec.armor,
      material: combatMaterial(siteMaterial(level, index)), tactic: spec.tactic,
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
    rampart = {
      height: spec.height, armor: spec.armor, gateArmor: fortSpec(race, fort, 'gate').armor,
      material: combatMaterial(fortMaterial(race, fort, 'rampart')),
      garrison: fort.buildingIds !== undefined && !('garrison' in fort) ? spec.garrison : fort.garrison,
    }
  }
  return {
    ...battle, homelands, starter, sites, towerRules, rampart, cityMaterial: level.cityWall && combatMaterial(level.cityWall.material),
    guards: level.town ? level.guards.map((home, i) => ({ ...home, creature: settlement[i] })) : level.guards,
    wardMaterial: level.cityWall?.ward && combatMaterial(level.cityWall.ward.material),
    outworkMaterial: level.cityWall?.outwork && combatMaterial(level.cityWall.outwork.material),
    unitSpecs: { player, settlement },
    legacyInfantry: { trigger: infantry.attacks[0].trigger, speed: infantry.body.speed },
  }
}
