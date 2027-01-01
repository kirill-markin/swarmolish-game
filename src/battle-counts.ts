import type { GameSnapshot } from './world.ts'

export type Stat = 'summoned' | 'fallen' | 'hits' | 'killed' | 'destroyed'
export type HitKind = 'melee' | 'blast' | 'arrow' | 'fire'
export type Counts = Map<string, number>

export function addCount(counts: Counts, key: string, value: number) {
  counts.set(key, (counts.get(key) ?? 0) + value)
}

export function deployed(frame: GameSnapshot | undefined, reserve: number): number {
  return frame?.guards.reduce((count, guard, i) => guard.hp && (guard.template ?? i) === reserve ? count + 1 : count, 0) ?? 0
}
