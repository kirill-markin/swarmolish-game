import { troopSpacing } from './world.ts'

export const lineTroops = 5
export const lineLength = lineTroops * troopSpacing
const legacyKey = 'swarmolish.line-drawn'

export class LegacyLessonCleanupError extends Error {}

export function legacyLineDrawn(): boolean {
  return localStorage.getItem(legacyKey) !== null
}

export function clearLegacyLesson(): void {
  try {
    if (legacyLineDrawn()) localStorage.removeItem(legacyKey)
  } catch (error) {
    throw new LegacyLessonCleanupError('Cannot clear legacy lesson progress.', { cause: error })
  }
}
