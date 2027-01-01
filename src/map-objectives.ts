import {
  attackVillage, buyFireball, captureVillage, castFireball, earnPoints, fireballMouse, fireballShortcut, fireballTouch,
  homeMouse, homeTouch, moveWizard, panKeyboard, panTouch, returnHome, selectFireball, zoomInMouse, zoomInTouch,
  zoomOut, zoomOutMouse, zoomOutTouch, zoomToFireball, zoomToVillage,
} from './locale/en/map-lessons.ts'
import type { Lesson } from './onboarding.ts'
import type { Hint, OpeningLesson } from './battle-objectives.ts'

export function mapHint(step: Exclude<Lesson, OpeningLesson>, playing: boolean, points: number, aimingFireball: boolean): Hint {
  const touch = matchMedia('(pointer: coarse)').matches
  switch (step) {
    case 'zoom': return { action: zoomOut, detail: touch ? zoomOutTouch : zoomOutMouse }
    case 'home': return { action: returnHome, detail: touch ? homeTouch : homeMouse }
    case 'wizard': return moveWizard
    case 'village': return { demo: playing ? 'capture' : 'closer', action: captureVillage,
      detail: playing ? attackVillage : zoomToVillage }
    case 'pan': return touch ? panTouch : panKeyboard
    case 'upgrade': return points ? buyFireball : { demo: 'capture', action: earnPoints, detail: '' }
    case 'selectFireball':
    case 'castFireball':
      if (!playing) return { demo: 'closer', action: zoomToFireball, detail: touch ? zoomInTouch : zoomInMouse }
      if (step === 'selectFireball' || !aimingFireball) {
        return { demo: 'selectFireball', action: selectFireball, detail: fireballShortcut }
      }
      return { action: castFireball, detail: touch ? fireballTouch : fireballMouse }
  }
}
