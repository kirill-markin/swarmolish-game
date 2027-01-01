import { emblem } from './emblems.ts'
import {
  closeUpgrades, buyFireball, closeJournal, openJournal, reopenJournal, castFireball, earnPoints, fireballMouse, fireballShortcut, fireballTouch,
  homeMouse, homeTouch, moveWizard, panKeyboard, panTouch, returnHome, selectFireball,
  zoomForFireball, zoomOut, zoomOutMouse, zoomOutTouch,
} from './locale/en/map-lessons.ts'
import type { Lesson } from './onboarding.ts'
import type { Hint, OpeningLesson } from './battle-objectives.ts'

export function mapHint(step: Exclude<Lesson, OpeningLesson>, points: number, aimingFireball: boolean, drawingScale: boolean): Hint {
  const touch = matchMedia('(pointer: coarse)').matches
  switch (step) {
    case 'zoom': return { action: zoomOut, detail: touch ? zoomOutTouch : zoomOutMouse }
    case 'home': return { action: returnHome, detail: touch ? homeTouch : homeMouse }
    case 'wizard': return moveWizard
    case 'openJournal': return openJournal
    case 'starQuest': return { ...reopenJournal, demo: 'openJournal' }
    case 'closeJournal': return closeJournal
    case 'closeUpgrades': return closeUpgrades
    case 'pan': return touch ? panTouch : panKeyboard
    case 'upgrade': return points ? buyFireball : { demo: 'capture', action: earnPoints, detail: '' }
    case 'selectFireball':
    case 'castFireball':
      if (step === 'selectFireball' || !aimingFireball) {
        if (!drawingScale) return { demo: 'closer', action: selectFireball, detail: zoomForFireball }
        const demo = document.querySelector('#fireball-demo')!
        if (!demo.firstElementChild) demo.innerHTML = emblem('fireball')
        return { demo: 'selectFireball', action: selectFireball, detail: fireballShortcut }
      }
      return { action: castFireball, detail: touch ? fireballTouch : fireballMouse }
  }
}
