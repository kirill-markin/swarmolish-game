import type { Biome } from './content/biomes.ts'
import type { Race } from './content/races.ts'
import type { Terrain } from './terrain.ts'
import type { Ability, Ranks, Spell } from './progression.ts'
import type { Fort } from './fort.ts'
import { fortifications, outpostSpec, strongholds, type Fortification, type Garrison, type Outpost, type Stronghold } from './content/buildings.ts'
import { materialId, type MaterialId } from './content/materials.ts'
import { infantry, type BattleUnit, type Faction, type Guard, type SettlementUnit } from './content/creatures.ts'
import type { Attack, Movement, UnitSlot } from './content/units.ts'

export const stepMs = 1000 / 30
export const radius = infantry.body.radius
export const eraserRadius = 7.5 * radius
export const troopSpacing = 2 * radius + 0.25
export const towerRadius = strongholds.keep.radius
export const projection = 0.72
export const stride = 6
export const passTicks = 5
// A negative crossing distance marks a single archer running through the ranks.
export const crossingTicks = (distance: number) => distance < 0 ? Math.ceil(-distance / 3.5) : passTicks
// Paired units walk opposite half circles around the midpoint.
export function passOffset(angle: number, distance: number, age: number, axis: 0 | 1): number {
  const facing = angle - axis * Math.PI / 2
  const progress = Math.min(1, age / crossingTicks(distance))
  if (distance < 0) return distance * (1 - progress) * Math.cos(facing)
  const turn = Math.PI * progress
  return -distance / 2 * (Math.cos(facing) + Math.cos(facing + turn))
}

export function passingPosition(data: Float32Array, i: number, axis: 0 | 1, tick: number): number {
  const age = tick + data[i + 4] + 1
  return data[i + axis] + passOffset(data[i + 2], data[i + 3], age, axis)
}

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
export type Site = Readonly<Point & { maxHp: number, garrison?: Garrison, material?: RecordedMaterial }>
export type Building = Site & { readonly kind?: Stronghold } // A keep unless specified.
export type Tower = Site & { readonly kind?: Outpost } // A bombard tower unless specified.
type LevelFort = Fort & { readonly materials?: Readonly<Partial<Record<Fortification, RecordedMaterial>>> }
export type GuardHome = Readonly<Point & {
  creature: Guard | SettlementUnit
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
  buildings: readonly Building[]
  towers: readonly Tower[]
  guards: readonly GuardHome[]
}>

// Index keeps first, then towers, as in GameSnapshot.hp.
export function siteSpec({ buildings, towers }: Pick<Level, 'buildings' | 'towers'>, index: number) {
  return index < buildings.length ? strongholds[buildings[index].kind ?? 'keep']
    : outpostSpec(towers[index - buildings.length].kind)
}

export function recruitDoor(tower: Tower, size: number): Point {
  return { x: tower.x, y: tower.y + outpostSpec(tower.kind).radius + size + 1 }
}

function recordedMaterial(material: RecordedMaterial): MaterialId {
  if (typeof material === 'number') return material
  if (!Object.hasOwn(legacyMaterials, material)) throw new RangeError(`Unknown legacy material ${material}`)
  return legacyMaterials[material]
}

export function siteMaterial(level: Pick<Level, 'buildings' | 'towers'>, index: number): MaterialId {
  const { buildings, towers } = level
  const site = index < buildings.length ? buildings[index] : towers[index - buildings.length]
  return site.material === undefined ? siteSpec(level, index).legacyMaterial : recordedMaterial(site.material)
}

export function fortMaterial(fort: LevelFort, kind: Fortification): MaterialId {
  const material = fort.materials?.[kind]
  return material === undefined ? fortifications[kind].legacyMaterial : recordedMaterial(material)
}

export type GuardSnapshot = Readonly<Point & {
  hp: number
  spawnedAt: number // Zero for initial guards and reserves before their first deployment.
  facing: number // Radians, as for infantry.
  idleTicks: number
  runPhase: number // -1 at rest, otherwise distance along the walk cycle.
  // -1 outside a strike, otherwise 0 through ticks - 1 including recovery.
  attackTick: number
  powerIndex?: number // Catalog index of the animated action, zero when omitted.
  airborne?: boolean
}>

export function guardStrike({ x, y, facing }: Point & { facing: number }, attack: Extract<Attack, { shape: 'forwardCircle' }>): Point {
  return { x: x + Math.cos(facing) * attack.areaRadius, y: y + Math.sin(facing) * attack.areaRadius }
}

export const deathStride = 5
export const deathPoseStride = 2
export const maxDeaths = 128
export const deathTicks = 18
export const vanishTicks = 18
export const effectTicks = 12
export const damageTicks = 20
export const powerImpactTicks = { single: 5, forwardCircle: 6 } as const

export type Damage = Readonly<Point & {
  tick: number
  amount: number
  kind: 'melee' | 'arrow' | 'fire' | 'blast' | 'sappers' | 'incoming'
}>
export type Erasure = Readonly<Point & { facing: number, kind: UnitSlot, tick: number, elevation?: number }>

export function unitElevation(movement: Movement | undefined, airborne: boolean | undefined): number {
  return airborne && movement?.kind === 'flight' ? movement.altitude : 0
}
export type CombatEffect = Readonly<Point & { kind: 'shieldWall' | 'shields' | 'reserves' | 'sappers', tick: number }>

export type PowerImpact = Readonly<Point & { tick: number, faction: Faction } & (
  | { kind: 'single' }
  | { kind: 'forwardCircle', feetY: number, radius: number, upfield: boolean }
)>

export type Shell = Readonly<Point & { tower: number, impact: number }>
export type Arrow = Readonly<Point & { toX: number, toY: number, target: number, impact: number, flaming: boolean, flightTicks?: number, faction?: Faction }>
export type Bolt = Readonly<Point & { height: number, toX: number, toY: number, impact: number }>
export type Repair = Readonly<{ workshop: number, target: number, tick: number }>
export type Heal = Readonly<{ hospital: number, guard: number, tick: number }>

// Cumulative audio counters survive coalesced worker ticks.
export type ImpactCounts = {
  bladeStone: number
  bladeArmor: number
  arrowStone: number
  arrowArmor: number
  slam: number
  blast: number
  breach: number
  collapse: number
}

export type Tool = UnitSlot | 'eraser'
export type GameCommand = Brush | { type: 'cast', spell: Spell } | { type: 'select', tool: Tool } | { type: 'stop' | 'pause' | 'resume' } | Recycle | { type: 'load', sessionId: number, level: Level, paused?: boolean }
export type GameSnapshot = Snapshot & {
  sessionId: number
  impacts: Readonly<ImpactCounts>
  castAt: Readonly<Partial<Record<Spell, number>>>
  spawnReadyAt?: Readonly<Partial<Record<UnitSlot, number>>>
  // Keeps followed by all towers, including zeroes for destroyed buildings.
  hp: readonly number[]
  burning: readonly number[] // Remaining fire ticks in building order.
  repairBudget: readonly number[] // Remaining repair allowance in building order.
  repairs: readonly Repair[] // Latest pulse. Workshop indexes Level.towers, target indexes hp.
  wallHp: readonly number[]
  guards: readonly GuardSnapshot[] // Level order, with dead and dormant slots at zero HP.
  heals: readonly Heal[] // Latest pulse. Hospital indexes Level.towers.
  training: readonly number[] // Ticks until ready, -1 if the exit is blocked, zero for inactive slots.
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
  shells: readonly Shell[]
  casualties: number // Troops lost since load.
  rosterRevision: number // Advance on troop removal, even if a spawn restores count.
  // Oldest first, age < deathTicks. Each entry is x, y, faction, tick, explosion flag.
  deaths: Float64Array
  deathUnits?: Int32Array // One per death. Player unit slot or settlement spec index, by faction.
  deathPoses?: Float32Array<ArrayBuffer> // Facing in radians and elevation per death.
  erasures: readonly Erasure[]
}

export function isVictory({ hp, guards }: Pick<GameSnapshot, 'hp' | 'guards'>): boolean {
  return hp.every(value => value === 0) && guards.every(g => g.hp === 0)
}

// Logical pixels above the playable ground for the roof and health bar.
export const keepOverhang = 40

// Keep the opening arena in view on desktop and a playable sprite size on small screens.
export function cameraFrame(width: number, height: number, level: Level, northOverhang?: number) {
  const portrait = height > width ? Math.min(width / 284, (height - 110) / 410, 1.65) : 1
  const scale = Math.max(1, portrait, Math.min(width / 792, (height - 156) / 426))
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
