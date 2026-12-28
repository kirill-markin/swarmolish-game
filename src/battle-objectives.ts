import type { Race } from './content/races.ts'
import { unit, unitFor } from './content/units.ts'
import type { Rewards } from './progression.ts'
import type { Badge } from './rendering/sheet.ts'
import type { GameSnapshot, Level } from './world.ts'

export function needsBattleUi(level: Level, faction: Race, rewards: Rewards): boolean {
  return rewards.some(({ kind }) => kind === 'spell')
    || Boolean(level.fort) || level.guards.length > 0
    || level.towers.some(({ kind }) => kind !== 'house' && kind !== 'mill')
    || (level.number === 6 && level.buildings.length > 0 && rewards.some(reward =>
      reward.kind === 'unit' && (reward.troop === unit.engineer || unitFor(faction, reward.troop).line === 'ranged')))
}

export function objectives(level: Level, frame: GameSnapshot | undefined) {
  const guards = frame
    ? frame.guards.filter(g => g.hp > 0).length
    : level.guards.filter(home => home.reserveFor === undefined).length
  const keeps = level.buildings.filter((_, i) => frame?.hp[i] !== 0).length
  const left = {
    keeps, guards, towers: 0, barracks: 0, hospital: 0, workshop: 0, arsenal: 0, watchtower: 0, house: 0,
    stables: 0, aviary: 0, menagerie: 0,
  }
  level.towers.forEach(({ kind }, i) => {
    if (frame?.hp[i + level.buildings.length] !== 0) left[kind === 'mill' ? 'house' : kind ?? 'towers']++
  })
  return left
}

export type Hint = { action: string, detail: string, kind?: Badge }

export const lineHint: Hint = { action: 'Draw a line of soldiers', detail: '' }
export const eraserHint: Hint = { action: 'Drag to erase troops', detail: 'Select a troop to summon again' }

export function drawHint(frame: GameSnapshot | undefined): Hint {
  return { action: frame?.casualties ? 'Draw reinforcements' : 'Draw your army', detail: 'Destroy every building' }
}
