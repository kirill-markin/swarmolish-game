import type { Ability, Ranks, Roster } from './progression.ts'
import type { Fort } from './fort.ts'
import { infantry, type Guard, type Troop } from './content/creatures.ts'

export const stepMs = 1000 / 30
export const radius = infantry.body.radius
export const eraserRadius = 3 * radius
export const troopSpacing = 2 * radius + 0.25
export const towerRadius = 43
export const projection = 0.72
export const stride = 6
export const passTicks = 5
// A negative crossing distance marks a single archer running through the ranks.
export const crossingTicks = (distance: number) => distance < 0 ? Math.ceil(-distance / 3.5) : passTicks
export const swingTicks = infantry.attacks[0].ticks

export type Point = { x: number, y: number }
export type Brush = Point & { type: 'down' | 'move' | 'up' }
type Recycle = { type: 'recycle', buffer: ArrayBuffer }
export type Command = Brush | { type: 'stop' | 'reset' } | Recycle
export type Snapshot = {
  tick: number
  hits: number
  count: number
  // Per soldier: x, y, facing angle, run phase, attack tick, troop ID.
  // Outside attacks (attack tick -1), a negative run phase is the negated tick when the unit stopped.
  // While passing, attack tick is -1 minus the start tick and run phase holds the crossing distance.
  data: Float32Array<ArrayBuffer>
}

export function viewport(width: number, height: number) {
  const scale = Math.min(width / 284, height / 248, Math.max(1, Math.sqrt(width * height / 240000)))
  const w = Math.round(width / scale)
  const h = Math.round(height / scale)
  return { w, h, cx: Math.round(w / 2), cy: Math.round(h / 2) + 27 }
}
export type View = ReturnType<typeof viewport>

// World coordinates are relative to the center of the map, before projection.
export type Building = Readonly<Point & { maxHp: number }>
export type Tower = Building & { readonly kind?: 'barracks' | 'workshop' | 'arsenal' }
export type GuardHome = Readonly<Point & {
  creature: Guard
  reserveFor?: number // Barracks index in Level.towers.
}>
export type Level = Readonly<{
  seed: number
  version: number
  number: number
  width: number
  height: number
  roster?: Roster
  abilities?: ReadonlySet<Ability>
  upgrades?: Ranks
  fort?: Fort
  buildings: readonly Building[]
  towers: readonly Tower[]
  guards: readonly GuardHome[]
}>

export type GuardSnapshot = Readonly<Point & {
  hp: number
  spawnedAt: number // Zero for initial guards and reserves before their first deployment.
  facing: number // Radians, as for infantry.
  idleTicks: number
  runPhase: number // -1 at rest, otherwise distance along the walk cycle.
  // -1 outside a strike, otherwise 0 through ticks - 1 including recovery.
  attackTick: number
}>

export function guardStrike({ x, y, facing }: GuardSnapshot, attack: Guard['attacks'][0]): Point {
  return { x: x + Math.cos(facing) * attack.areaRadius, y: y + Math.sin(facing) * attack.areaRadius }
}

export const deathStride = 5
export const maxDeaths = 128
export const deathTicks = 18
export const vanishTicks = 18
export const effectTicks = 12

export type Erasure = Readonly<Point & { facing: number, kind: Troop, tick: number }>
export type CombatEffect = Readonly<Point & { kind: 'shieldWall' | 'shields' | 'reserves' | 'sappers', tick: number }>

export type Shell = Readonly<Point & { tower: number, impact: number }>
export type Arrow = Readonly<Point & { toX: number, toY: number, target: number, impact: number, flaming: boolean }>
export type Repair = Readonly<{ workshop: number, target: number, tick: number }>

// Cumulative so coalesced worker ticks need no per-hit event queue.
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

export type Tool = Troop | 'eraser'
export type GameCommand = Brush | { type: 'select', tool: Tool } | { type: 'stop' | 'pause' | 'resume' } | Recycle | { type: 'load', sessionId: number, level: Level }
export type GameSnapshot = Snapshot & {
  sessionId: number
  impacts: Readonly<ImpactCounts>
  // Keeps followed by all towers, including zeroes for destroyed buildings.
  hp: readonly number[]
  burning: readonly number[] // Remaining fire ticks in building order.
  repairBudget: readonly number[] // Remaining repair allowance in building order.
  repairs: readonly Repair[] // Latest pulse. Workshop indexes Level.towers, target indexes hp.
  wallHp: readonly number[]
  guards: readonly GuardSnapshot[] // Level order, with dead and dormant slots at zero HP.
  arrows: readonly Arrow[]
  effects: readonly CombatEffect[]
  shells: readonly Shell[]
  casualties: number // Troops lost since load.
  rosterRevision: number // Advance on troop removal, even if a spawn restores count.
  // Oldest first, age < deathTicks. Each entry is x, y, faction, tick, explosion flag.
  deaths: Float64Array
  erasures: readonly Erasure[]
}

export function isVictory({ hp, guards }: Pick<GameSnapshot, 'hp' | 'guards'>): boolean {
  return hp.every(value => value === 0) && guards.every(g => g.hp === 0)
}

// Logical pixels above the playable ground for the roof and health bar.
export const keepOverhang = 40

export function levelViewport(width: number, height: number, level: Level): View {
  const compact = width <= 680 || height <= 480
  const top = Math.min(height / 4, compact ? 72 : 120)
  const bottom = Math.min(height / 4, height * 0.05 + (compact ? 50 : 72))
  // Leave the full warning visible where a pursuing guard can reach the toolbar.
  let side = 0, below = 0
  for (const { y, creature } of level.guards) {
    const edge = creature.body.radius + 2 * radius
    const reach = 2 * creature.attacks[0].areaRadius
    const lowest = Math.min(y + creature.behavior.leash, level.height / 2 - edge)
    side = Math.max(side, Math.ceil(reach - edge))
    below = Math.max(below, Math.ceil((lowest + reach - level.height / 2) * projection) + 1)
  }
  const scale = Math.min(width / (level.width + 2 * side), (height - top - bottom) / (level.height * projection + keepOverhang + below))
  const w = 2 * Math.ceil(width / scale / 2)
  const h = Math.ceil(height / scale)
  return { w, h, cx: w / 2, cy: Math.round((h + (top - bottom) * h / height + keepOverhang - below) / 2) }
}
