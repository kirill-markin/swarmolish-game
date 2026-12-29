import { projection, stride, troopSpacing, type Point, type Snapshot, type View } from './world.ts'

export const lineTroops = 5
export const lineLength = lineTroops * troopSpacing
export const eraserTroops = 10

type OpenGroundTroop = Point & { erased?: number }
type VisibleArea = { left: number, right: number, top: number, bottom: number }

// Both the battle grid and the open-ground brush erase at the soldier's ground position.
export function enoughEraserTargets(frame: Snapshot, view: View, site: Point, strays: readonly OpenGroundTroop[],
  area: VisibleArea): boolean {
  const visible = (x: number, y: number) => x + view.cx >= area.left && x + view.cx <= area.right
    && y * projection + view.cy >= area.top && y * projection + view.cy <= area.bottom
  let count = 0
  for (let i = 0; i < frame.count * stride; i += stride) {
    if (visible(frame.data[i], frame.data[i + 1]) && ++count === eraserTroops) return true
  }
  for (const troop of strays) {
    if (troop.erased === undefined && visible(troop.x - site.x, troop.y - site.y) && ++count === eraserTroops) return true
  }
  return false
}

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
