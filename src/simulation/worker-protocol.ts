import type { BattleGround } from '../generation/world-settlements.ts'
import type { NativeWorld } from './native-terrain.ts'
import type { Spell } from '../progression.ts'
import type { GameSnapshot, Level, Point, Tool, View } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { StrokeSample } from './stroke.ts'

export type Region = {
  type: 'region'
  revision: number
  sessionId: number
  // The leading sites need render snapshots. Remaining sites only simulate.
  visible?: number
  sites: (Point & { id: number })[]
  add: { id: number, level: BattleInput, field?: BattleGround, captured: boolean }[]
}

export type IdleTroop = Point & { id: number, damage?: number, hurtUntil?: number, slot: Exclude<Tool, 'eraser'> }

export type GameCommand = Region | StrokeSample | { type: 'cast', spell: Spell, target: Point, end?: Point, path?: readonly Point[] } | { type: 'select', tool: Tool }
  | { type: 'presence', field?: import('../town-presence.ts').PresenceField }
  | { type: 'wizard', point: Point, vulnerable: boolean, hp?: number, abilities?: Level['abilities'], phoenixUsed?: boolean }
  | { type: 'prepare-defenses', world?: NativeWorld }
  | { type: 'stop' | 'resume' | 'suppress-hold' | 'drain' | 'recallAll' }
  | { type: 'settle', site: number }
  | { type: 'rebuild', entry: Region['add'][number], origin: Point, sessionId: number, troops: IdleTroop[], landing?: Point }
  | { type: 'catastrophe', impacts: readonly import('../generation/scars.ts').Scar[], sites: number[] }
  | { type: 'join', troops: IdleTroop[] }
  | { type: 'raid', view: View }
  | { type: 'summon', slot: Exclude<Tool, 'eraser'>, request: number, reply: MessagePort }
  | { type: 'finish-summon', slot: Exclude<Tool, 'eraser'>, request: number, placed?: number, ticks?: number }
  | { type: 'restore-country', troops: Pick<IdleTroop, 'id' | 'slot'>[] }
  | { type: 'leave-country', id: number, cause?: 'death' }
  | { type: 'pause', request?: number, troop?: number, district?: number }
  | { type: 'sounds', enabled: boolean }
  | { type: 'recycle', buffer: ArrayBuffer, others?: ArrayBuffer[] }
  | { type: 'expand', field: BattleGround }
  | { type: 'load' | 'restart', sessionId: number, level: BattleInput, paused: boolean, sounds?: boolean, site?: number, origin?: Point, captured?: boolean }

export type DefenseReply = { type: 'defenses-ready' } | { type: 'defenses-failed', message: string }
export type WorkerReply = GameSnapshot | DefenseReply | { type: 'drained' }

export function isClearing(level: Level): boolean {
  return level.number === 1 && !level.buildings.length && !level.towers.length && level.guards.length > 0
}

export function needsDefenses(level: Level): boolean {
  return !!level.spells?.size || !!level.abilities?.size || (level.roster?.length ?? 0) > 1
    || !!level.fort || !!level.cityWall || level.buildings.length > 0 || level.towers.length > 0 || (level.guards.length > 0 && !isClearing(level))
}
