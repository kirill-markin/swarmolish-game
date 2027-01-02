import { distanceToSegmentSquared } from './terrain.ts'
import type { MagicEffect, Point } from './world.ts'

export const maxSpellPoints = 256

// A stroke is immutable after release. Reuse its bounds for the whole crowd
// and its arc lengths for the moving vortex and the ice crest.
const measurements = new WeakMap<readonly Point[], {
  left: number, right: number, top: number, bottom: number, length: number, distances: number[]
}>()

export function measurePath(path: readonly Point[]) {
  const cached = measurements.get(path)
  if (cached) return cached
  let { x: left, y: top } = path[0]
  let right = left, bottom = top, length = 0
  const distances = [0]
  for (let i = 1; i < path.length; i++) {
    const { x, y } = path[i]
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
    length += Math.hypot(x - path[i - 1].x, y - path[i - 1].y)
    distances.push(length)
  }
  const metrics = { left, right, top, bottom, length, distances }
  measurements.set(path, metrics)
  return metrics
}

export function validSpellPath(path: readonly Point[], start: Point, end: Point | undefined, limit: number) {
  if (!end || path.length < 2 || path.length > maxSpellPoints || !limit) return false
  const last = path[path.length - 1]
  const { length } = measurePath(path)
  return path[0].x === start.x && path[0].y === start.y && last.x === end.x && last.y === end.y
    && length > 0 && length <= limit + .0001
}

export function alongPath(path: readonly Point[], distance: number): Point {
  const { distances, length } = measurePath(path)
  if (distance >= length) return path[path.length - 1]
  let lo = 0, hi = path.length - 1
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1
    if (distances[mid] <= distance) lo = mid
    else hi = mid
  }
  const a = path[lo], b = path[hi]
  const t = (distance - distances[lo]) / (distances[hi] - distances[lo])
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

export function iceBlocks(wall: MagicEffect, point: Point, size: number): boolean {
  const radius = wall.radius + size
  const path = wall.path
  if (!path) return distanceToSegmentSquared(point, wall, wall.end!) < radius * radius
  const { left, right, top, bottom } = measurePath(path)
  if (point.x < left - radius || point.x > right + radius || point.y < top - radius || point.y > bottom + radius) return false
  for (let i = 1; i < path.length; i++) {
    if (distanceToSegmentSquared(point, path[i - 1], path[i]) < radius * radius) return true
  }
  return false
}

export function pushFromIce(wall: MagicEffect, point: Point, size: number, clear: (p: Point) => boolean): Point | undefined {
  if (!iceBlocks(wall, point, size)) return
  const path = wall.path ?? [wall, wall.end!]
  let nearest = Infinity, direction = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    const d = distanceToSegmentSquared(point, a, b)
    if (d >= nearest) continue
    nearest = d
    const dx = b.x - a.x, dy = b.y - a.y
    const side = dx * (point.y - a.y) - dy * (point.x - a.x)
    direction = Math.atan2(dy, dx) + (side < 0 ? -1 : 1) * Math.PI / 2
  }
  // Start on the nearer bank, then fan out around turns and occupied ground.
  const radius = size + wall.radius
  for (let r = radius - Math.sqrt(nearest) + .25; r <= 3 * radius; r += Math.max(3, size)) {
    for (let i = 0; i < 16; i++) {
      const angle = direction + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 8
      const p = { x: Math.fround(point.x + Math.cos(angle) * r), y: Math.fround(point.y + Math.sin(angle) * r) }
      if (!iceBlocks(wall, p, size) && clear(p)) return p
    }
  }
}
