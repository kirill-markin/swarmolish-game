import type { BattleGround } from '../generation/world-settlements.ts'
import type { Spell } from '../progression.ts'
import type { Brush, GameSnapshot, Level, Tool } from '../world.ts'
import type { BattleInput } from './battle-input.ts'

export type GameCommand = Brush | { type: 'cast', spell: Spell } | { type: 'select', tool: Tool }
  | { type: 'stop' | 'resume' | 'prepare-defenses' | 'zoom-out' | 'settle' }
  | { type: 'eraser-lesson', active: boolean }
  | { type: 'pause', request?: number, troop?: number }
  | { type: 'recycle', buffer: ArrayBuffer }
  | { type: 'expand', field: BattleGround }
  | { type: 'load', sessionId: number, level: BattleInput, paused: boolean, site?: number, captured?: boolean }

export type DefenseReply = { type: 'defenses-ready' } | { type: 'defenses-failed', message: string }
export type WorkerReply = GameSnapshot | DefenseReply

export function needsDefenses({ fort, guards, towers, sites }: Level & Partial<Pick<BattleInput, 'sites'>>): boolean {
  return !!fort || guards.length > 0 || towers.length > 0 || sites?.some(site => site.tactic !== undefined) === true
}
