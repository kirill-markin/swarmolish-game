import { bombard } from './bombard.ts'
import { materialId, materialSchedule, type MaterialId, type MaterialSchedule } from './materials.ts'
import type { Race } from './races.ts'
import { unitCatalogs, type PostRole, type UnitSlot } from './units.ts'

export type Garrison = Readonly<{ shots: number, reloadTicks: number, range: number }>
const { wood, brick, stone } = materialId
type StructureMaterials = Readonly<{ legacyMaterial: MaterialId, materialSchedule: MaterialSchedule }>

type Spec = Readonly<{
  radius: number
  height: number // Logical pixels from the ground to the roof, where arrows start and bars sit.
  garrison: Garrison
}> & StructureMaterials

type Recruit = Readonly<{ ticks: number, ranks: readonly Readonly<{ from: number, role: PostRole }>[] }>
type Support = Readonly<{ range: number } & (
  | { kind: 'attack', scale: number }
  | { kind: 'heal', amount: number }
  | { kind: 'repair', fraction: number, maxPerPulse: number, allowance: number }
  | { kind: 'recovery', ticks: number }
)>
type OutpostSpec = Spec & Readonly<{ maxHp: number, recruit?: Recruit, support?: Support, placementOdds?: number }>
export const supportRange = 210
export const reserveTicks = 150

// One arrow drops an unshielded infantry soldier or archer.
export const bolt = { damage: 48, flightTicks: 12, hitRadius: 8 } as const

export const strongholds = {
  hut: { radius: 28, height: 50, durability: 0.347, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood]), garrison: { shots: 1, reloadTicks: 45, range: 120 } },
  manor: { radius: 40, height: 80, durability: 0.8, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood], [5, brick], [13, stone]), garrison: { shots: 3, reloadTicks: 36, range: 150 } },
  abbey: { radius: 42, height: 100, durability: 0.9, legacyMaterial: stone,
    materialSchedule: materialSchedule([1, wood], [5, brick], [10, stone]), garrison: { shots: 3, reloadTicks: 32, range: 155 } },
  keep: { radius: 43, height: 115, durability: 1, legacyMaterial: stone,
    materialSchedule: materialSchedule([1, wood], [5, stone]), garrison: { shots: 6, reloadTicks: 30, range: 175 } },
} as const satisfies Record<string, Spec & { durability: number }>
export type Stronghold = keyof typeof strongholds

export const outposts = {
  bombard: { radius: bombard.radius, height: 72, maxHp: bombard.maxHp, legacyMaterial: stone,
    materialSchedule: materialSchedule([1, wood], [4, brick], [10, stone]), garrison: { shots: 1, reloadTicks: 30, range: 110 } },
  watchtower: {
    radius: 20, height: 98, maxHp: 1280, legacyMaterial: stone,
    materialSchedule: materialSchedule([1, wood], [5, brick], [10, stone]), garrison: { shots: 2, reloadTicks: 24, range: 185 },
    recruit: { ticks: 240, ranks: [{ from: 11, role: 'archer' }, { from: 17, role: 'archerVeteran' }, { from: 24, role: 'archerElite' }] },
  },
  barracks: {
    radius: 30, height: 62, maxHp: 1520, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood], [12, brick]), garrison: { shots: 1, reloadTicks: 28, range: 130 },
    recruit: { ticks: reserveTicks, ranks: [{ from: 8, role: 'infantry' }, { from: 13, role: 'infantryVeteran' }, { from: 20, role: 'infantryElite' }] },
    support: { kind: 'attack', range: supportRange, scale: 1.25 },
  },
  hospital: {
    radius: 30, height: 62, maxHp: 1280, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood], [12, brick]), garrison: { shots: 1, reloadTicks: 30, range: 120 },
    recruit: { ticks: 300, ranks: [{ from: 7, role: 'medic' }] },
    support: { kind: 'heal', range: supportRange, amount: 64 },
  },
  workshop: {
    radius: 30, height: 62, maxHp: 1280, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood], [14, brick]), garrison: { shots: 1, reloadTicks: 30, range: 120 },
    recruit: { ticks: 270, ranks: [{ from: 9, role: 'engineer' }] },
    support: { kind: 'repair', range: supportRange, fraction: 0.03, maxPerPulse: 80, allowance: 0.25 },
  },
  arsenal: {
    radius: 30, height: 68, maxHp: 1680, legacyMaterial: stone,
    materialSchedule: materialSchedule([1, wood], [10, brick], [15, stone]), garrison: { shots: 2, reloadTicks: 28, range: 140 },
    support: { kind: 'recovery', range: supportRange, ticks: 10 },
  },
  house: {
    radius: 25, height: 54, maxHp: 640, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood]), garrison: { shots: 1, reloadTicks: 50, range: 105 },
    recruit: { ticks: 270, ranks: [{ from: 6, role: 'worker' }] },
  },
  mill: {
    radius: 22, height: 66, maxHp: 800, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood], [15, brick]), garrison: { shots: 1, reloadTicks: 50, range: 105 },
    recruit: { ticks: 210, ranks: [{ from: 6, role: 'worker' }] },
  },
  stables: {
    radius: 30, height: 62, maxHp: 1200, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood], [16, brick]), garrison: { shots: 1, reloadTicks: 38, range: 125 },
    recruit: { ticks: 330, ranks: [{ from: 12, role: 'fast' }] }, placementOdds: 2,
  },
  aviary: {
    radius: 30, height: 68, maxHp: 1400, legacyMaterial: wood,
    materialSchedule: materialSchedule([1, wood], [18, brick]), garrison: { shots: 2, reloadTicks: 36, range: 140 },
    recruit: { ticks: 450, ranks: [{ from: 16, role: 'flier' }] }, placementOdds: 3,
  },
  menagerie: {
    radius: 42, height: 100, maxHp: 2160, legacyMaterial: stone,
    materialSchedule: materialSchedule([1, wood], [22, stone]), garrison: { shots: 3, reloadTicks: 36, range: 145 },
    recruit: { ticks: 900, ranks: [{ from: 22, role: 'legendary' }] }, placementOdds: 6,
  },
} as const satisfies Record<string, OutpostSpec>
export type Outpost = Exclude<keyof typeof outposts, 'bombard'>

export function outpostSpec(kind: Outpost | undefined): OutpostSpec {
  return outposts[kind ?? 'bombard']
}

export function recruitAt(kind: Outpost | undefined, difficulty: number, race: Race): UnitSlot | undefined {
  const { posts } = unitCatalogs[race]
  const role = outpostSpec(kind).recruit?.ranks.findLast(rank => rank.from <= difficulty && posts[rank.role] !== undefined)?.role
  return role && posts[role]?.slot
}

export const fortifications = {
  rampart: { legacyMaterial: stone, materialSchedule: materialSchedule([1, wood], [5, brick], [10, stone]), height: 24, garrison: { shots: 1, reloadTicks: 75, range: 115 } },
  gate: { legacyMaterial: stone, materialSchedule: materialSchedule([1, wood], [7, brick], [15, stone]) },
} as const satisfies { rampart: StructureMaterials & { height: number, garrison: Garrison }, gate: StructureMaterials }
export type Fortification = keyof typeof fortifications
export const rampartHeight = fortifications.rampart.height
