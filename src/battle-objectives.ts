import { captureSettlement, chooseUnit, dragToDraw, dragToRecall, drawLine, recallSoldiers, selectRecall, zoomToDraw } from './locale/en/lessons.ts'
import { drawGoal, eraseGoal } from './lesson.ts'
import type { Lesson } from './onboarding.ts'

export type Hint = {
  action: string
  detail: string
  demo?: Lesson | 'closer'
  progress?: { value: number, goal: number }
}

export type OpeningLesson = 'draw' | 'erase' | 'capture'

export function openingHint(step: OpeningLesson, playing: boolean, drawing: boolean, erasing: boolean, drawn: number, erased: number): Hint {
  switch (step) {
    case 'draw':
      if (!playing) return { demo: 'closer', action: zoomToDraw, detail: '' }
      if (!drawing) return chooseUnit
      return { action: drawLine, detail: dragToDraw,
        progress: { value: Math.min(drawn, drawGoal), goal: drawGoal } }
    case 'erase':
      return { action: recallSoldiers, detail: erasing ? dragToRecall : selectRecall,
        progress: { value: erased, goal: eraseGoal } }
    case 'capture': return captureSettlement
  }
}
