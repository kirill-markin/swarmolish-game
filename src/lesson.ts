import { troopSpacing } from './world.ts'

export const lineTroops = 5
export const lineLength = lineTroops * troopSpacing
const key = 'swarmolish.line-drawn'

// Browsers that block site data throw on any localStorage access. The game stays playable and repeats the lesson.
export function recallLine(): boolean {
  try {
    return localStorage.getItem(key) !== null
  } catch (error) {
    console.warn('Cannot read lesson progress.', { key, error })
    return false
  }
}

export function rememberLine(): void {
  try {
    localStorage.setItem(key, 'true')
  } catch (error) {
    console.warn('Cannot save lesson progress.', { key, error })
  }
}
