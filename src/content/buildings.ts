import { civilianSites, siteRecipes, type CivilianSite, type SiteRecipe } from './building-art.ts'
import type { bombard } from './bombard.ts'
import { buildingDefinitions, retiredBuildingIds } from './building-definitions.ts'
import { buildingPlacement } from './building-placement.ts'
import { materialFor, materialSchedule, type MaterialId, type MaterialSchedule } from './materials.ts'
import type { Race } from './races.ts'
import { unitCatalogs, type UnitSlot } from './units.ts'

declare const buildingBrand: unique symbol
export type BuildingId = number & { readonly [buildingBrand]: true }

export type Garrison = Readonly<{ shots: number, reloadTicks: number, range: number }>
type StructureMaterials = Readonly<{ defaultMaterial: MaterialId, materialSchedule: MaterialSchedule }>

type Identity = Readonly<{ contentId: number, name: string, armor: number }> & StructureMaterials
export type SiteTactic = 'beam' | 'magma' | 'collapse' | 'explosive'
type Footprint = Readonly<{ radius: number, height: number, garrison?: Garrison, tactic?: SiteTactic }>
type Recruit = Readonly<{
  ticks: number
  ranks: readonly Readonly<{ from: number, unitId: number }>[]
  standingReserve?: true
}>
export type Support = Readonly<{ range: number } & (
  | { kind: 'heal', amount: number }
  | { kind: 'repair', fraction: number, maxPerPulse: number }
)>
export type Stronghold = 'hut' | 'manor' | 'abbey' | 'keep'
export type Outpost = 'watchtower' | 'barracks' | 'hospital' | 'workshop' | 'house' | 'mill' | 'stables' | 'aviary' | 'menagerie'
export type OutpostJob = Outpost | 'bombard'
export type Fortification = 'rampart' | 'gate'
type StrongholdEntry = Identity & Footprint & Readonly<{ art: SiteRecipe | 'keep', durability: number, recruit?: Recruit }>
type OutpostEntry = Identity & Footprint & Readonly<{
  art: SiteRecipe
  maxHp: number
  recruit?: Recruit
  support?: Support
  bombard?: typeof bombard
  yard?: Readonly<{ spacing: number, radius: number }>
  plot?: true
  civilian?: true
  guardBuffer?: number
  placementOdds?: number
  countsAs?: 'watchtower' | 'house' | 'stables' | 'aviary' | 'menagerie'
}>
type RampartEntry = Identity & Readonly<{ art: 'rampart', height: number, garrison?: Garrison }>
type GateEntry = Identity & Readonly<{ art: 'gate' }>
export type BuildingDefinition = StrongholdEntry | OutpostEntry | RampartEntry | GateEntry
type Definition<T> = T & Readonly<{ contentId: BuildingId }>
export type StrongholdSpec = Definition<StrongholdEntry>
export type OutpostSpec = Definition<OutpostEntry>
type RampartSpec = Definition<RampartEntry>
type GateSpec = Definition<GateEntry>
export type BuildingSpec = StrongholdSpec | OutpostSpec | RampartSpec | GateSpec

type Primary = Exclude<Stronghold, 'abbey'>
type RequiredChoices = readonly [number, ...number[]]
export type BuildingPlacement = Readonly<{
  strongholds: Readonly<Record<Primary, RequiredChoices> & { abbey?: readonly number[] }>
  outposts: Readonly<Partial<Record<OutpostJob, readonly number[]>>>
  fortifications?: Readonly<Record<Fortification, RequiredChoices>>
}>

type Choices<T> = readonly [T, ...T[]]
type BuildingCatalog = Readonly<{
  strongholds: Readonly<Record<Primary, Choices<StrongholdSpec>> & { abbey: readonly StrongholdSpec[] }>
  outposts: Readonly<Partial<Record<OutpostJob, readonly OutpostSpec[]>>>
  fortifications?: Readonly<{ rampart: Choices<RampartSpec>, gate: Choices<GateSpec> }>
  civilian: ReadonlyMap<CivilianSite, OutpostSpec>
  byId: ReadonlyMap<number, BuildingSpec>
}>

const stronghold = (spec: BuildingSpec): spec is StrongholdSpec => 'durability' in spec
const outpost = (spec: BuildingSpec): spec is OutpostSpec => 'maxHp' in spec
const rampart = (spec: BuildingSpec): spec is RampartSpec => spec.art === 'rampart'
const gate = (spec: BuildingSpec): spec is GateSpec => spec.art === 'gate'

const positive = (value: number) => Number.isFinite(value) && value > 0

function validateOutpost(race: Race, { recruit, support, guardBuffer, contentId, placementOdds, yard, plot }: OutpostEntry): void {
  if ((plot && !yard) || (yard && (!positive(yard.radius) || !positive(yard.spacing)))) {
    throw new RangeError(`Invalid yard for ${race} building ${contentId}`)
  }
  if (support) {
    const valid = support.kind === 'heal' ? positive(support.amount)
      : positive(support.fraction) && support.fraction <= 1 && positive(support.maxPerPulse)
    if (!positive(support.range) || !valid) {
      throw new RangeError(`Invalid ${support.kind} support for ${race} building ${contentId}`)
    }
  }
  if (guardBuffer !== undefined && (!support || support.kind === 'repair'
    || !Number.isFinite(guardBuffer) || guardBuffer < 0 || guardBuffer >= support.range)) {
    throw new RangeError(`Invalid guard placement buffer for ${race} building ${contentId}`)
  }
  if (placementOdds !== undefined && (!Number.isSafeInteger(placementOdds) || placementOdds < 1 || !recruit)) {
    throw new RangeError(`Invalid specialist placement odds for ${race} building ${contentId}`)
  }
}

function validateProducer(race: Race, { recruit, contentId }: StrongholdEntry | OutpostEntry): void {
  if (recruit && (!Number.isSafeInteger(recruit.ticks) || recruit.ticks < 1 || !recruit.ranks.length)) {
    throw new RangeError(`Invalid recruitment schedule for ${race} building ${contentId}`)
  }
  let previous = 0
  for (const { from, unitId } of recruit?.ranks ?? []) {
    const unit = unitCatalogs[race].content.get(unitId)
    if (unit?.status !== 'active' || unit.unit.art === 'legendary' || !Number.isSafeInteger(from) || from <= previous) {
      throw new RangeError(`Invalid recruitment rank ${unitId} at difficulty ${from} for ${race} building ${contentId}`)
    }
    previous = from
  }
}

export function defineBuildingCatalogs(
  definitions: Readonly<Record<Race, readonly BuildingDefinition[]>>,
  placement: Readonly<Record<Race, BuildingPlacement>>,
): Readonly<Record<Race, BuildingCatalog>> {
  const claimed = new Set<number>(retiredBuildingIds)

  function catalog(race: Race): BuildingCatalog {
    const byId = new Map<number, BuildingSpec>()
    for (const entry of definitions[race]) {
      const { contentId, art } = entry
      if (!Number.isSafeInteger(contentId) || contentId < 1 || claimed.has(contentId)) {
        throw new RangeError(`Invalid or duplicated ${race} building ID ${contentId}`)
      }
      if (!Number.isSafeInteger(entry.armor) || entry.armor < 0) {
        throw new RangeError(`Invalid armor for ${race} building ${contentId}`)
      }
      const validArt = 'durability' in entry ? art === 'keep' || siteRecipes.some(recipe => recipe === art)
        : 'maxHp' in entry ? siteRecipes.some(recipe => recipe === art) : art === 'rampart' || art === 'gate'
      if (!validArt) throw new RangeError(`Unknown artwork ${art} for ${race} building ${contentId}`)
      if ('maxHp' in entry) validateOutpost(race, entry)
      if ('recruit' in entry) validateProducer(race, entry)
      materialFor(entry.defaultMaterial)
      materialSchedule(...entry.materialSchedule)
      claimed.add(contentId)
      byId.set(contentId, { ...entry, contentId: contentId as BuildingId })
    }

    function resolve<T extends BuildingSpec>(id: number, job: string, accepts: (spec: BuildingSpec) => spec is T): T {
      const spec = byId.get(id)
      if (!spec || !accepts(spec)) throw new RangeError(`Invalid ${race} building ID ${id} for ${job}`)
      return spec
    }
    function choices<T extends BuildingSpec>(ids: readonly number[], job: string, accepts: (spec: BuildingSpec) => spec is T): T[] {
      if (new Set(ids).size !== ids.length) throw new RangeError(`Duplicate ${race} placement choice for ${job}`)
      return ids.map(id => resolve(id, job, accepts))
    }
    function required<T extends BuildingSpec>(ids: readonly number[] | undefined, job: string, accepts: (spec: BuildingSpec) => spec is T): Choices<T> {
      const [first, ...others] = choices(ids ?? [], job, accepts)
      if (!first) throw new RangeError(`Missing ${race} placement for ${job}`)
      return [first, ...others]
    }
    const sites: Partial<Record<OutpostJob, readonly OutpostSpec[]>> = {}
    const { strongholds, outposts, fortifications } = placement[race]
    for (const job of Object.keys(outposts) as OutpostJob[]) {
      sites[job] = choices(outposts[job] ?? [], job, outpost)
    }
    const civilian = new Map<CivilianSite, OutpostSpec>()
    for (const spec of byId.values()) {
      if (!outpost(spec) || !spec.civilian) continue
      const kind = civilianSites.find(k => k === spec.art)
      if (!kind || civilian.has(kind)) throw new RangeError(`Invalid civilian building ${spec.art} for ${race}`)
      civilian.set(kind, spec)
    }
    return {
      strongholds: {
        hut: required(strongholds.hut, 'hut', stronghold),
        manor: required(strongholds.manor, 'manor', stronghold),
        keep: required(strongholds.keep, 'keep', stronghold),
        abbey: choices(strongholds.abbey ?? [], 'abbey', stronghold),
      },
      outposts: sites,
      ...(fortifications && { fortifications: {
        rampart: required(fortifications.rampart, 'rampart', rampart),
        gate: required(fortifications.gate, 'gate', gate),
      } }),
      byId, civilian,
    }
  }

  return { humans: catalog('humans'), demons: catalog('demons') }
}

export { reserveTicks, supportRange } from './building-definitions.ts'
export { bolt } from './battle-rules.ts'

export const buildingCatalogs = /* @__PURE__ */ defineBuildingCatalogs(buildingDefinitions, buildingPlacement)

export function buildingFor(race: Race, id: number): BuildingSpec {
  const spec = buildingCatalogs[race].byId.get(id)
  if (!spec) throw new RangeError(`Unknown ${race} building ID ${id}`)
  return spec
}

export function recruitAt(spec: StrongholdSpec | OutpostSpec, difficulty: number, race: Race): UnitSlot | undefined {
  const rank = spec.recruit?.ranks.findLast(({ from }) => from <= difficulty)
  if (!rank) return
  const unit = unitCatalogs[race].content.get(rank.unitId)
  if (unit?.status !== 'active') throw new RangeError(`Invalid ${race} recruit ID ${rank.unitId} for building ${spec.contentId}`)
  return unit.unit.slot
}

export function reserveTrainingTicks(spec: StrongholdSpec | OutpostSpec, recorded?: number): number | undefined {
  return spec.recruit?.ticks ?? (recorded || undefined)
}

export function standingRecruitAt(spec: StrongholdSpec | OutpostSpec, difficulty: number, race: Race): UnitSlot | undefined {
  return spec.recruit?.standingReserve ? recruitAt(spec, difficulty, race) : undefined
}
