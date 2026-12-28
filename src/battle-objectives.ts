import type { Race } from './content/races.ts'
import { unitFor } from './content/units.ts'
import type { Rewards } from './progression.ts'
import type { Badge } from './rendering/sheet.ts'
import { towerSpec, type GameSnapshot, type Level } from './world.ts'

export function needsBattleUi(level: Level, faction: Race, rewards: Rewards): boolean {
  return rewards.some(({ kind }) => kind === 'spell')
    || Boolean(level.fort) || level.guards.length > 0
    || level.towers.some(tower => towerSpec(level.race, tower).countsAs !== 'house')
    || (level.number === 6 && level.buildings.length > 0 && rewards.some(reward =>
      reward.kind === 'unit' && (['engineer', 'ranged'].includes(unitFor(faction, reward.troop).line))))
}

export type Hint = { action: string, detail: string, kind?: Badge }

export const lineHint: Hint = { action: 'Draw a line of soldiers', detail: '' }
export const eraserHint: Hint = { action: 'Drag to erase troops', detail: 'Select a troop to summon again' }

export function drawHint(frame: GameSnapshot | undefined): Hint {
  return { action: frame?.casualties ? 'Draw reinforcements' : 'Draw your army', detail: 'Destroy every building' }
}
