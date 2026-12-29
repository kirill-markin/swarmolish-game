import type { BattleGround } from '../generation/world-settlements.ts'
import type { Spell } from '../progression.ts'
import type { Brush, GameSnapshot, Level, Tool, View } from '../world.ts'
import type { BattleInput } from './battle-input.ts'

export type GameCommand = Brush | { type: 'cast', spell: Spell } | { type: 'select', tool: Tool }
  | { type: 'stop' | 'resume' | 'prepare-defenses' | 'zoom-out' | 'settle' }
  | { type: 'raid', view: View }
  | { type: 'pause', request?: number, troop?: number }
  | { type: 'recycle', buffer: ArrayBuffer }
  | { type: 'expand', field: BattleGround }
  | { type: 'load', sessionId: number, level: BattleInput, paused: boolean, site?: number, captured?: boolean }

export type DefenseReply = { type: 'defenses-ready' } | { type: 'defenses-failed', message: string }
export type WorkerReply = GameSnapshot | DefenseReply

export function isClearing(level: Level): boolean {
  return level.number === 1 && !level.buildings.length && !level.towers.length && level.guards.length > 0
}

export function needsDefenses(level: Level & Partial<Pick<BattleInput, 'sites'>>): boolean {
  const { fort, guards, towers, sites } = level
  return !!fort || (guards.length > 0 && !isClearing(level)) || towers.length > 0 || sites?.some(site => site.tactic !== undefined) === true
}
