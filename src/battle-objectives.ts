import { drawGoal, eraseGoal } from './lesson.ts'
import { isMac } from './input/wheel.ts'
import type { Lesson } from './onboarding.ts'
import type { Badge } from './rendering/sheet.ts'
import type { GameSnapshot } from './world.ts'

export type Hint = {
  action: string
  detail: string
  kind?: Badge
  demo?: Lesson | 'closer'
  progress?: { value: number, goal: number }
}

type LessonContext = { playing: boolean, drawing: boolean, erasing: boolean, points: number, units: number, drawn: number, erased: number }

export function onboardingHint(step: Lesson, { playing, drawing, erasing, points, units, drawn, erased }: LessonContext): Hint {
  const touch = matchMedia('(pointer: coarse)').matches
  switch (step) {
    case 'draw':
      if (!playing) return { demo: 'closer', action: 'Zoom in to draw a line', detail: '' }
      if (!drawing) return { action: 'Select a unit to draw', detail: 'Choose a unit on the bar or in Army & Skills' }
      return { action: 'Draw a line of soldiers', detail: 'Drag on open ground',
        progress: { value: Math.min(drawn, drawGoal), goal: drawGoal } }
    case 'erase':
      return { action: 'Erase your soldiers', detail: erasing ? 'Drag over your troops' : 'Select the Eraser',
        progress: { value: erased, goal: eraseGoal } }
    case 'capture': return { action: 'Capture a settlement', detail: 'Destroy every building and defeat every guard' }
    case 'zoom': return { action: 'Zoom all the way out', detail: touch ? 'Pinch inward or tap −' : isMac ? 'Pinch inward or press −' : 'Scroll down or press −' }
    case 'home': return { action: 'Return home', detail: touch ? 'Tap Home at the bottom right' : 'Click Home at the bottom right' }
    case 'wizard': return { action: 'Move your wizard', detail: 'Drag your wizard to the highlighted area' }
    case 'pan': return touch
      ? { action: 'Move the map', detail: 'Drag with two fingers' }
      : { action: 'Move with WASD', detail: isMac ? 'Or slide two fingers on the trackpad' : 'Or use the arrow keys' }
    case 'upgrade': return points
      ? { action: 'Buy your first upgrade', detail: 'Tap the highlighted Upgrades button at the top right' }
      : { demo: 'capture', action: 'Capture a settlement to earn points', detail: '' }
    case 'switch':
      if (units < 2) return { demo: points ? 'upgrade' : 'capture', action: 'Unlock a second unit', detail: points ? 'Choose a unit in Upgrades and press Buy' : 'Capture a settlement to earn points' }
      if (!playing) return { demo: 'closer', action: 'Zoom in to switch units', detail: touch ? 'Spread fingers or tap +' : isMac ? 'Spread fingers or press +' : 'Scroll up or press +' }
      return { demo: 'switch', action: 'Switch between units', detail: 'Choose a different unit on the bar or in Army & Skills' }
  }
}

export const eraserHint: Hint = { action: 'Drag to erase troops', detail: 'Select a troop to summon again' }

export function drawHint(frame: GameSnapshot | undefined): Hint {
  return { action: frame?.casualties ? 'Draw reinforcements' : 'Draw your army', detail: 'Destroy every building' }
}
