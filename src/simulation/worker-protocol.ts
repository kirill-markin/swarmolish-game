import type { Spell } from '../progression.ts'
import type { Brush, GameSnapshot, Level, Tool } from '../world.ts'
import type { BattleInput } from './battle-input.ts'

export type GameCommand = Brush | { type: 'cast', spell: Spell } | { type: 'select', tool: Tool }
  | { type: 'stop' | 'pause' | 'resume' | 'prepare-defenses' }
  | { type: 'recycle', buffer: ArrayBuffer }
  | { type: 'load', sessionId: number, level: BattleInput, paused: boolean }

export type DefenseReply = { type: 'defenses-ready' } | { type: 'defenses-failed', message: string }
export type WorkerReply = GameSnapshot | DefenseReply

export function needsDefenses({ fort, guards, towers }: Level): boolean {
  return !!fort || guards.length > 0 || towers.length > 0
}
