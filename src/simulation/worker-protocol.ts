import type { BattleGround } from '../generation/world-settlements.ts'
import type { Spell } from '../progression.ts'
import type { Brush, GameSnapshot, Level, Point, Tool, View } from '../world.ts'
import type { BattleInput } from './battle-input.ts'

export type Region = {
  type: 'region'
  sessionId: number
  sites: (Point & { id: number })[]
  add: { id: number, level: BattleInput, field?: BattleGround, captured: boolean }[]
}

export type IdleTroop = Point & { id: number, slot: Exclude<Tool, 'eraser'> }

export type GameCommand = Region | Brush | { type: 'cast', spell: Spell } | { type: 'select', tool: Tool }
  | { type: 'stop' | 'prepare-defenses' | 'zoom-out' }
  | { type: 'resume', preserveErasures?: boolean }
  | { type: 'settle', site: number }
  | { type: 'join', troops: IdleTroop[] }
  | { type: 'raid', view: View }
  | { type: 'summon', slot: Exclude<Tool, 'eraser'>, ticks: number, reply: MessagePort }
  | { type: 'pause', request?: number, troop?: number, district?: number }
  | { type: 'recycle', buffer?: ArrayBuffer, others?: ArrayBuffer[] }
  | { type: 'expand', field: BattleGround }
  | { type: 'load' | 'restart', sessionId: number, level: BattleInput, paused: boolean, site?: number, captured?: boolean }

export type DefenseReply = { type: 'defenses-ready' } | { type: 'defenses-failed', message: string }
export type WorkerReply = GameSnapshot | DefenseReply

export function isClearing(level: Level): boolean {
  return level.number === 1 && !level.buildings.length && !level.towers.length && level.guards.length > 0
}

export function needsDefenses(level: Level & Partial<Pick<BattleInput, 'sites'>>): boolean {
  const { fort, guards, towers, sites } = level
  return !!fort || (guards.length > 0 && !isClearing(level)) || towers.length > 0 || sites?.some(site => site.tactic !== undefined || !!site.garrison) === true
}
