import { soldierRadius } from './content/battle-rules.ts'
import type { Ability } from './progression.ts'
import type { Attack, Movement } from './content/units.ts'
import type { GameSnapshot, Point } from './world.ts'

export const stepMs = 1000 / 30
export const radius = soldierRadius
export const pursuitRadius = 1200
export const eraserRadius = 7.5 * radius
export const troopSpacing = 2 * radius + 0.25
export const brushRows = [1, 3, 7, 15] as const
export type BrushRows = typeof brushRows[number]

export function maxBrushRows(abilities: ReadonlySet<Ability> | undefined): BrushRows {
  if (abilities?.has('wideBrushIII')) return 15
  if (abilities?.has('wideBrushII')) return 7
  return abilities?.has('wideBrush') ? 3 : 1
}

// Orthographic camera 30° above ground. A world diagonal advances two pixels per row.
export const projection = 1 / 2
export const stride = 6
export const rest = { stand: 0, sit: 1, lie: 2 } as const
export type Rest = typeof rest[keyof typeof rest]

// Four poses occupy three phase units each. Keep a pose for at least three
// ticks even on roads with trained speed. Retreat runs in reverse.
export function advanceRun(phase: number, distance: number, phasePerUnit: number): number {
  const change = Math.max(-1, Math.min(1, distance * phasePerUnit))
  return Math.fround(Math.max(0, phase) + change + 12) % 12
}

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

export function guardStrike({ x, y, facing }: Point & { facing: number }, attack: Extract<Attack, { shape: 'forwardCircle' }>): Point {
  const offset = attack.areaRadius
  return { x: x + Math.cos(facing) * offset, y: y + Math.sin(facing) * offset }
}

export const deathStride = 5
export const deathPoseStride = 2
export const maxDeaths = 128
export const deathTicks = 18
export const vanishTicks = 18
export const summonTicks = 9
export const effectTicks = 12
export const damageTicks = 20
export const healthBarTicks = Math.round(6000 / stepMs)
export const deflectionTicks = 12
export const powerImpactTicks = { single: 5, forwardCircle: 6 } as const

export function unitElevation(movement: Movement | undefined, airborne: boolean | undefined): number {
  return airborne && movement?.kind === 'flight' ? movement.altitude : 0
}

export function isVictory({ hp, guards, awaitingRaid }: Pick<GameSnapshot, 'hp' | 'guards' | 'awaitingRaid'>): boolean {
  return !awaitingRaid && hp.every(value => value === 0) && guards.every(g => g.hp === 0)
}

// Logical pixels above the playable ground for the roof and health bar.
export const keepOverhang = 56

export function productionDoor(site: Point, radius: number, size: number): Point {
  return { x: site.x, y: site.y + radius + size + 1 }
}
