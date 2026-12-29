import type { Race } from './content/races.ts'
import { unitFor } from './content/units.ts'
import { drawGoal, eraseGoal } from './lesson.ts'
import { isClearing } from './simulation/worker-protocol.ts'
import type { Lesson } from './onboarding.ts'
import type { Rewards } from './progression.ts'
import type { Badge } from './rendering/sheet.ts'
import { towerSpec, type GameSnapshot, type Level } from './world.ts'

export function needsBattleUi(level: Level, faction: Race, rewards: Rewards): boolean {
  return rewards.some(({ kind }) => kind === 'spell')
    || Boolean(level.fort) || (level.guards.length > 0 && !isClearing(level))
    || level.towers.some(tower => towerSpec(level.race, tower).countsAs !== 'house')
    || (level.number === 6 && level.buildings.length > 0 && rewards.some(reward =>
      reward.kind === 'unit' && (['engineer', 'ranged'].includes(unitFor(faction, reward.troop).line))))
}

export type Hint = { action: string, detail: string, kind?: Badge }

type LessonContext = { playing: boolean, drawing: boolean, erasing: boolean, points: number, units: number, drawn: number, erased: number }

export function onboardingHint(step: Lesson, { playing, drawing, erasing, points, units, drawn, erased }: LessonContext): Hint {
  const touch = matchMedia('(pointer: coarse)').matches
  switch (step) {
    case 'draw':
      if (!playing) return { action: 'Zoom in to draw a line', detail: '' }
      if (!drawing) return { action: 'Select a unit to draw', detail: 'Choose a unit on the bar or in Army & Skills' }
      return { action: 'Draw a line of soldiers',
        detail: `Drag on open ground · ${Math.min(drawn, drawGoal)}/${drawGoal}` }
    case 'erase': return { action: 'Erase your soldiers',
      detail: `${erasing ? 'Drag over your troops' : 'Select the Eraser'} · ${erased}/${eraseGoal}` }
    case 'capture': return { action: 'Capture a settlement', detail: 'Destroy every building and defeat every guard' }
    case 'zoom': return { action: 'Zoom all the way out', detail: touch ? 'Pinch inward or tap −' : 'Scroll down or press −' }
    case 'pan': return touch
      ? { action: 'Move the map', detail: 'Drag with two fingers' }
      : { action: 'Move with WASD', detail: 'Or use the arrow keys' }
    case 'upgrade': return points
      ? { action: 'Buy your first upgrade', detail: 'Tap the highlighted Upgrades button at the top right' }
      : { action: 'Capture a settlement to earn points', detail: '' }
    case 'switch': return units < 2
      ? { action: 'Unlock a second unit', detail: points ? 'Choose a unit in Upgrades and press Buy' : 'Capture a settlement to earn points' }
      : { action: 'Switch between units', detail: playing ? 'Choose a different unit on the bar or in Army & Skills' : 'Zoom in to see the unit bar' }
  }
}

export const eraserHint: Hint = { action: 'Drag to erase troops', detail: 'Select a troop to summon again' }

export function drawHint(frame: GameSnapshot | undefined): Hint {
  return { action: frame?.casualties ? 'Draw reinforcements' : 'Draw your army', detail: 'Destroy every building' }
}
