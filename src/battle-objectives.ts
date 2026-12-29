import type { Race } from './content/races.ts'
import { unitFor } from './content/units.ts'
import type { Lesson } from './onboarding.ts'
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

type LessonContext = { playing: boolean, drawing: boolean, erasing: boolean, spawn: boolean, points: number, units: number }

export function onboardingHint(step: Lesson, { playing, drawing, erasing, spawn, points, units }: LessonContext): Hint {
  const touch = matchMedia('(pointer: coarse)').matches
  switch (step) {
    case 'draw':
      if (!playing) return { action: 'Zoom in to draw a line', detail: '' }
      if (!drawing) return { action: 'Select a unit to draw', detail: 'Choose a unit on the bar or in Army' }
      return { action: spawn ? 'Draw a line of units' : 'Draw a practice line', detail: 'Drag across open ground' }
    case 'erase': return erasing
      ? { action: 'Erase a soldier', detail: 'Drag over one of your troops to resume combat' }
      : { action: 'Select the Eraser', detail: 'Combat is paused' }
    case 'capture': return { action: 'Capture a settlement', detail: 'Destroy every building and defeat every guard' }
    case 'zoom': return { action: touch ? 'Pinch to zoom' : 'Scroll to zoom', detail: 'Or use the + and − buttons' }
    case 'pan': return touch
      ? { action: 'Drag to move the map', detail: playing ? 'Tap the four arrows first' : '' }
      : { action: 'Move with WASD', detail: 'Or use the arrow keys' }
    case 'upgrade': return points
      ? { action: 'Make an upgrade', detail: 'Open Upgrades, choose a unit and press Buy' }
      : { action: 'Capture a settlement to earn points', detail: '' }
    case 'switch': return units < 2
      ? { action: 'Unlock a second unit', detail: points ? 'Choose a unit in Upgrades and press Buy' : 'Capture a settlement to earn points' }
      : { action: 'Switch between units', detail: playing ? 'Choose a different unit on the bar or in Army' : 'Zoom in to see the unit bar' }
  }
}

export const eraserHint: Hint = { action: 'Drag to erase troops', detail: 'Select a troop to summon again' }

export function drawHint(frame: GameSnapshot | undefined): Hint {
  return { action: frame?.casualties ? 'Draw reinforcements' : 'Draw your army', detail: 'Destroy every building' }
}
