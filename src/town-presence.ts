import type { Point } from './world.ts'
import type { Town } from './kingdom.ts'
import { segmentIndex } from './generation/world-grid.ts'
import { wizardRadius } from './wizard.ts'

export type PresenceCircle = Point & { radius: number }
export type Presence = ReturnType<typeof indexPresence>

export function townPresence(towns: readonly Town[], owned: ReadonlyMap<number, Point>) {
  return indexPresence(towns.map(({ id, level }) => {
    const { x, y } = owned.get(id)!
    return { x, y, radius: wizardRadius + 64 * Math.ceil(Math.sqrt(level)) }
  }))
}

export function indexPresence(centers: readonly PresenceCircle[]) {
  const nearby = segmentIndex(centers.map(p => ({ a: p, b: p, radius: p.radius })), 0, wizardRadius)
  function covers(x: number, y: number) {
    for (const { a, radius } of nearby(x, y)) {
      if ((x - a.x) ** 2 + (y - a.y) ** 2 <= radius ** 2) return true
    }
    return false
  }
  return { centers, covers }
}
