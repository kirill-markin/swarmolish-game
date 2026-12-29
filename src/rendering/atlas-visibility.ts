import type { AtlasBounds } from '../input/atlas.ts'
import type { Point } from '../world.ts'
import { atlasTileSize, coversScreen, lastDepthSize, type Tile } from './atlas-tiles.ts'

// Settlement sheets and depth enter the cache with the native tile. Micro
// workers can finish first, even though the native requests went out first.
export function microCoverage<T>(screen: AtlasBounds, size: number, cache: ReadonlyMap<string, T>, previousDepth: number) {
  const native = coversScreen(screen, atlasTileSize, cache)
  return {
    native,
    depth: native ? atlasTileSize : previousDepth,
    ready: native && coversScreen(screen, size, cache),
  }
}

export function scaleFades(trim: () => void) {
  const pending = new Map<number, Promise<Animation>[]>()
  return {
    async track(size: number, transitions: Promise<Animation>[]) {
      pending.delete(size)
      if (!transitions.length) return
      pending.set(size, transitions)
      // CSS cancels the previous fade on reversal. Only the newest one owns cleanup.
      await Promise.allSettled(transitions)
      if (pending.get(size) !== transitions) return
      pending.delete(size)
      trim()
    },
    retains(size: number) { return pending.has(size) },
    canFocus(size: number) {
      return size < lastDepthSize && ![...pending.keys()].some(other => other <= size)
    },
  }
}

export function nearestDetail(tiles: Iterable<{ tile: Tile, points?: Float64Array }>, size: number,
  x: number, y: number, radius: number, screen?: AtlasBounds): Point | undefined {
  let nearest: Point | undefined
  let distance = radius ** 2
  for (const { tile, points } of tiles) {
    if (!points || tile.size !== size || x + radius < tile.left || x - radius > tile.left + size ||
      y + radius < tile.top || y - radius > tile.top + size) continue
    for (let i = 0; i < points.length; i += 2) {
      if (screen && (points[i] < screen.left || points[i] >= screen.right ||
        points[i + 1] < screen.top || points[i + 1] >= screen.bottom)) continue
      const dx = points[i] - x, dy = points[i + 1] - y
      const d = dx * dx + dy * dy
      if (d > distance) continue
      distance = d
      nearest = { x: points[i], y: points[i + 1] }
    }
  }
  return nearest
}
