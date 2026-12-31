import type { GameSnapshot } from './world.ts'

export function deployed(frame: GameSnapshot | undefined, reserve: number): number {
  return frame?.guards.reduce((count, guard, i) => guard.hp && (guard.template ?? i) === reserve ? count + 1 : count, 0) ?? 0
}
