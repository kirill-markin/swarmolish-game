import type { Biome } from './content/biomes.ts'
import type { Race } from './content/races.ts'
import type { Terrain } from './terrain.ts'
import type { Ability, Ranks, Spell } from './progression.ts'
import type { CityWall, Fort } from './fort.ts'
import { buildingCatalogs, buildingFor, type BuildingId, type BuildingSpec, type Fortification, type Garrison, type Outpost, type OutpostSpec, type Stronghold, type StrongholdSpec } from './content/buildings.ts'
import { materialId, type MaterialId } from './content/materials.ts'
import { infantry, type BattleUnit, type Faction, type Guard, type SettlementUnit } from './content/creatures.ts'
import type { UnitSlot } from './content/units.ts'
import { inspectionZoom } from './rendering/atlas-tiles.ts'
import { isClearing } from './simulation/worker-protocol.ts'

import { keepOverhang, projection, productionDoor, type Rest } from './world-core.ts'

export * from './world-core.ts'

export const towerRadius = buildingCatalogs.humans.legacy.strongholds.keep.radius
export const swingTicks = infantry.attacks[0].ticks

export type Point = { x: number, y: number }
export type Brush = Point & { type: 'down' | 'move' | 'up' }
type Recycle = { type: 'recycle', buffer: ArrayBuffer }
export type Command = Brush | { type: 'stop' | 'reset' } | Recycle
export type Snapshot = {
  tick: number
  hits: number
  count: number
  // Per soldier: x, y, facing angle, run phase, attack tick, faction-local unit slot.
  // Outside attacks (attack tick -1), a negative run phase is the negated tick when the unit stopped.
  // While passing, attack tick is -1 minus the start tick and run phase holds the crossing distance.
  data: Float32Array<ArrayBuffer>
}

export type View = { w: number, h: number, cx: number, cy: number }

// World coordinates are relative to the center of the map, before projection.
const legacyMaterials = { wood: materialId.wood, brick: materialId.brick, stone: materialId.stone } as const
type RecordedMaterial = MaterialId | keyof typeof legacyMaterials
type SiteFootprint = Readonly<{ radius: number, height: number }>
export type Site = Readonly<Point & { maxHp: number, footprint?: SiteFootprint, garrison?: Garrison, material?: RecordedMaterial }>
type SiteIdentity<Legacy> = Readonly<{ buildingId: BuildingId, kind?: never } | { buildingId?: never, kind?: Legacy }>
export type Building = Site & SiteIdentity<Stronghold>
export type Tower = Site & SiteIdentity<Outpost>
type LevelFort = Fort & Readonly<{
  buildingIds?: Readonly<Record<Fortification, BuildingId>>
  materials?: Readonly<Partial<Record<Fortification, RecordedMaterial>>>
}>
export type DefenderTuning = Readonly<{ maxHp: number, damage: number, areaRadius: number | null }>
export type GuardHome = Readonly<Point & {
  creature: Guard | SettlementUnit
  tuning?: DefenderTuning
  reserveFor?: number // Production site index in Level.towers.
  patrol?: readonly [Point, Point]
}>
export type Level = Readonly<{
  seed: number
  version: number
  race: Race
  biome: Biome
  number: number
  width: number
  height: number
  terrain?: Terrain
  playerRace?: Race // Omit to use the original human brush and training bonuses.
  roster?: readonly UnitSlot[]
  abilities?: ReadonlySet<Ability>
  spells?: ReadonlySet<Spell>
  upgrades?: Ranks
  fort?: LevelFort
  cityWall?: CityWall
  buildings: readonly Building[]
  towers: readonly Tower[]
  // A resolved roster owns its producer links. Indexed by tower, with zero for towers without reserves.
  reserveTicks?: readonly number[]
  guards: readonly GuardHome[]
}>

function strongholdSpec(recordedRace: Race | undefined, building: Building): StrongholdSpec {
  const race = recordedRace ?? 'humans'
  const spec = building.buildingId === undefined ? buildingCatalogs[race].legacy.strongholds[building.kind ?? 'keep']
    : buildingFor(race, building.buildingId)
  if (!spec || !('durability' in spec)) throw new RangeError(`Invalid ${race} stronghold ${building.buildingId ?? building.kind}`)
  return spec
}

export function towerSpec(recordedRace: Race | undefined, tower: Tower): OutpostSpec {
  const race = recordedRace ?? 'humans'
  const spec = tower.buildingId === undefined ? buildingCatalogs[race].legacy.outposts[tower.kind ?? 'bombard']
    : buildingFor(race, tower.buildingId)
  if (!spec || !('maxHp' in spec)) throw new RangeError(`Invalid ${race} outpost ${tower.buildingId ?? tower.kind}`)
  return spec
}

// Index keeps first, then towers, as in GameSnapshot.hp.
type Sites = Pick<Level, 'buildings' | 'towers'> & Partial<Pick<Level, 'race'>>
export function siteSpec({ buildings, towers, race }: Sites, index: number) {
  return index < buildings.length ? strongholdSpec(race, buildings[index])
    : towerSpec(race, towers[index - buildings.length])
}

export function siteFootprint(site: Site, spec: SiteFootprint): SiteFootprint {
  return site.footprint ?? spec
}

export function recruitDoor(race: Race, tower: Tower, size: number): Point {
  return productionDoor(tower, siteFootprint(tower, towerSpec(race, tower)).radius, size)
}

export function fortSpec<K extends Fortification>(recordedRace: Race | undefined, fort: LevelFort, kind: K):
  Extract<BuildingSpec, { art: K }> {
  const race = recordedRace ?? 'humans'
  const id = fort.buildingIds?.[kind]
  if (fort.buildingIds && id === undefined) throw new RangeError(`Missing ${race} ${kind} ID`)
  const spec = id === undefined ? buildingCatalogs[race].legacy.fortifications[kind] : buildingFor(race, id)
  if (spec.art !== kind) {
    throw new RangeError(`Invalid ${race} ${kind} ${id}`)
  }
  return spec as Extract<BuildingSpec, { art: K }>
}

function recordedMaterial(material: RecordedMaterial): MaterialId {
  if (typeof material === 'number') return material
  if (!Object.hasOwn(legacyMaterials, material)) throw new RangeError(`Unknown legacy material ${material}`)
  return legacyMaterials[material]
}

export function siteMaterial(level: Sites, index: number): MaterialId {
  const { buildings, towers } = level
  const site = index < buildings.length ? buildings[index] : towers[index - buildings.length]
  return site.material === undefined ? siteSpec(level, index).legacyMaterial : recordedMaterial(site.material)
}

export function fortMaterial(race: Race, fort: LevelFort, kind: Fortification): MaterialId {
  const spec = fortSpec(race, fort, kind)
  const material = fort.materials?.[kind]
  return material === undefined ? spec.legacyMaterial : recordedMaterial(material)
}

export type CivilianSnapshot = Readonly<Point & {
  facing: number // Radians, as for guards.
  runPhase: number // -1 at rest, otherwise a phase in [0, 12).
  activity: 'idle' | 'walk' | 'flee' | 'repair' | 'dead'
  diedAt?: number // Local tick, retained until peace.
}>

export type GuardSnapshot = Readonly<Point & {
  hp: number
  hurtUntil?: number
  template?: number // Extra recruits refer to the original reserve in Level.guards.
  spawnedAt: number // Zero for initial guards and reserves before their first deployment.
  facing: number // Radians, as for infantry.
  rest?: Rest
  idleTicks: number
  runPhase: number // -1 at rest, otherwise a phase in [0, 12) along the walk cycle.
  // -1 outside a strike, otherwise 0 through ticks - 1 including recovery.
  attackTick: number
  powerIndex?: number // Catalog index of the animated action, zero when omitted.
  airborne?: boolean
}>

export type Damage = Readonly<Point & {
  tick: number
  amount: number
  elevation?: number
  flash?: Faction
  kind: 'melee' | 'arrow' | 'fire' | 'blast' | 'sappers' | 'incoming'
}>
export type Erasure = Readonly<Point & { facing: number, kind: UnitSlot, tick: number, elevation?: number }>

export type CombatEffect = Readonly<Point & { kind: 'shieldWall' | 'shields' | 'reserves' | 'sappers' | 'rush' | 'cover' | 'disrupt' | 'expose', tick: number }>

export type Deflection = Readonly<Point & { tick: number, ricochet?: number, elevation?: number }>
export type SiteEffect = Readonly<{ site: number, until: number } & (
  | { kind: 'gust' | 'volley' | 'spentCharge' }
  | { kind: 'cinders', point: Point }
  | { kind: 'ward' | 'charge', guard: number }
)>
export type PowerImpact = Readonly<Point & {
  kind: 'forwardCircle', tick: number, faction: Faction, feetY: number, radius: number, upfield: boolean
}>

export type Shell = Readonly<Point & { tower: number, impact: number }>
export type Arrow = Readonly<Point & { toX: number, toY: number, target: number, impact: number, flaming: boolean, flightTicks?: number, faction?: Faction, sourceElevation?: number, elevation?: number }>
export type Bolt = Readonly<Point & { height: number, toX: number, toY: number, impact: number, elevation?: number }>
export type Repair = Readonly<{ workshop: number, target: number, tick: number }>
export type Heal = Readonly<{ hospital: number, guard: number, tick: number }>

export type Impact = 'bladeStone' | 'bladeArmor' | 'arrowStone' | 'arrowArmor' | 'slam' | 'blast' | 'breach' | 'collapse'
// Local x,y pairs since the last snapshot, including coalesced ticks.
export type Impacts = Partial<Record<Impact, number[]>>

export type Tool = UnitSlot | 'eraser'
export type InspectedTroop = Readonly<{ tool: UnitSlot, hp: number, airborne: boolean }>
export type BuildingCondition = Pick<GameSnapshot, 'sessionId' | 'hp' | 'wallHp' | 'keepGate' | 'cityWall'>
export type GameSnapshot = Snapshot & {
  district?: number
  regionRevision?: number
  departed?: Map<number, BuildingCondition>
  changes?: import('./kingdom-stats.ts').Counts
  neighbors?: { id: number, frame: GameSnapshot }[]
  captures?: number[]
  joined?: number[]
  checkpoint?: number
  summonTick?: number
  sessionId: number
  pauseRequest?: number
  erasedByBrush: number
  awaitingRaid?: boolean
  wartime: boolean
  warChangedAt?: number // Local tick of the last transition, including one between delivered frames.
  inspectedTroop?: InspectedTroop
  wounded?: readonly { offset: number, fraction: number }[]
  rests?: Uint8Array
  troopIds?: Int32Array // Battle-local identities in packed troop order.
  impacts?: Impacts
  castAt: Readonly<Partial<Record<Spell, number>>>
  spawnReadyAt?: Readonly<Partial<Record<UnitSlot, number>>>
  // Keeps followed by all towers, including zeroes for destroyed buildings.
  hp: readonly number[]
  burning: readonly number[] // Remaining fire ticks in building order.
  repairBudget: readonly number[] // Remaining repair allowance in building order.
  repairs: readonly Repair[] // Latest pulse. Workshop is the repair source in Level.towers. Target indexes hp.
  wallHp: readonly number[] // Keep sections in fort.walls order.
  wallRevision?: number // Changes on a gate transition, breach or collapse.
  keepGate?: Readonly<{ hp: number, maxHp: number, open: boolean, breached: boolean }>
  cityWall?: Readonly<{ hp: readonly number[], open: readonly boolean[], breached: boolean, access?: number }> // citySections order.
  civilians?: readonly CivilianSnapshot[] // Stable local slots of Level.race, absent in the clearing and after capture.
  guards: readonly GuardSnapshot[] // Level order followed by reusable recruit slots, zero HP when vacant.
  heals: readonly Heal[] // Latest pulse. Hospital is the healing source in Level.towers.
  training: readonly number[] // By original reserve. Ticks until ready, -1 for a blocked exit, -2 at capacity, zero when inactive.
  // Without a power index, the attack tick refers to powers[0].
  playerPowerIndices?: Readonly<Partial<Record<number, number>>> // Data offset to catalog power index.
  // Optional for recorded battles.
  unitSpecs?: Readonly<{
    player: Readonly<Partial<Record<UnitSlot, BattleUnit>>>
    settlement: readonly SettlementUnit[]
  }>
  airborne?: readonly number[] // Offsets into data.
  unitHeals?: readonly Readonly<Point & { tick: number, amount: number, faction: Faction }>[]
  powerImpacts?: readonly PowerImpact[]
  arrows: readonly Arrow[]
  bolts: readonly Bolt[] // Enemy arrows, earliest impact first.
  effects: readonly CombatEffect[]
  damage: readonly Damage[]
  deflections?: readonly Deflection[]
  siteEffects?: readonly SiteEffect[]
  shells: readonly Shell[]
  casualties: number // Troops lost since load.
  rosterRevision: number // Advance on troop removal, even if a spawn restores count.
  // Oldest first, age < deathTicks. Each entry is x, y, faction, tick, explosion flag.
  deaths: Float64Array
  deathUnits?: Int32Array // One per death. Player unit slot or settlement spec index, by faction.
  deathPoses?: Float32Array<ArrayBuffer> // Facing in radians and elevation per death.
  erasures: readonly Erasure[]
}

const openingZoom = inspectionZoom + .05

export function cameraFrame(width: number, height: number, level: Level, northOverhang?: number) {
  const portrait = height > width ? Math.min(width / 284, (height - 110) / 410, 1.65) : 1
  const available = height - 156
  const fit = Math.max(1, portrait, Math.min(width / 792, available / 426))
  // The tutorial locks zoom-out. Reserve a row per edge for rounding the control insets.
  const fitsOpening = isClearing(level) && width >= level.width * openingZoom
    && available >= (level.height * projection + keepOverhang + 2) * openingZoom
  const scale = fitsOpening ? Math.max(fit, openingZoom) : fit
  const w = Math.ceil(width / scale), h = Math.ceil(height / scale)
  const top = Math.ceil(Math.min(height / 4, 64) * h / height)
  const bottom = Math.ceil(Math.min(height / 4, 92) * h / height)
  const side = level.guards.length ? 44 : 12
  const above = Math.ceil(level.height * projection / 2) + keepOverhang + top
  const below = Math.ceil(level.height * projection / 2) + bottom
  const cx = Math.round(w / 2), cy = Math.round((h + above - below) / 2)
  const limitX = Math.max(0, Math.ceil((level.width + 2 * side - w) / 2))
  const limitY = Math.max(0, Math.ceil((above + below - h) / 2))
  const limitNorth = Math.max(limitY, Math.ceil(level.height * projection / 2 + (northOverhang ?? 0) - cy))
  function viewAt(x: number, y: number): View {
    const dx = Math.max(-limitX, Math.min(limitX, Math.round(x)))
    const dy = Math.max(-limitNorth, Math.min(limitY, Math.round(y)))
    return { w, h, cx: cx - dx, cy: cy - dy }
  }
  return { viewAt, limitX, limitY, limitNorth }
}

export function levelViewport(width: number, height: number, level: Level): View {
  return cameraFrame(width, height, level).viewAt(0, 0)
}
