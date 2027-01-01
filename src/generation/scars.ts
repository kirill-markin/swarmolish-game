import type { LegendarySpell } from '../content/spells.ts'
import { mix } from '../random.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import type { Point } from '../world.ts'

// Absent on circular legacy strikes. An empty list still identifies a surveyed contour.
export type Scar = Readonly<Point & { spell: LegendarySpell, radius: number, ring?: true, front?: true,
  reserveGrowth?: true | 2, destroyed?: readonly number[] }>

export type SurveyedScar = Scar & { destroyed: readonly number[] }

export function validScars(value: unknown): value is readonly Scar[] {
  return Array.isArray(value) && value.every(s => s && (s.reserveGrowth === undefined || s.reserveGrowth === true || s.reserveGrowth === 2) && Number.isFinite(s.x) && Number.isFinite(s.y)
    && Math.abs(s.x) <= 200000 && Math.abs(s.y) <= 200000 && Number.isFinite(s.radius) && s.radius > 0 && s.radius <= 20000
    && (s.destroyed === undefined || s.reserveGrowth === undefined && Array.isArray(s.destroyed)
      && s.destroyed.every((id: number) => Number.isSafeInteger(id) && id >= 0) && new Set(s.destroyed).size === s.destroyed.length)
    && (s.front === undefined || (s.spell !== 'moonfall' || s.destroyed) && s.front === true)
    && (s.ring === undefined || s.spell === 'blackHole' && s.ring === true)
    && (s.spell === 'armageddon' || s.spell === 'blackHole' || s.spell === 'cataclysm' || s.spell === 'moonfall'))
}

export const impactFringe = 18
export const innerFraction = .86
const outlines = new WeakMap<Scar, readonly Point[]>()
const turn = Math.PI * 2

// A closed, star-shaped footprint allows a single edge lookup per terrain sample.
// Vary broad bays and small outcrops independently. The casting radius bounds both.
export function scarOutline(scar: Scar): readonly Point[] {
  const cached = outlines.get(scar)
  if (cached) return cached
  const { x, y, radius } = scar
  const count = radius > 1000 ? 512 : radius > 200 ? 256 : 64
  const seed = mix(Math.round(x) ^ Math.imul(Math.round(y), 374761393))
  const points = Array.from({ length: count }, (_, i) => {
    function band(n: number) {
      const t = i * n / count, k = Math.floor(t), f = t - k
      const a = mix(seed ^ (n + k)), b = mix(seed ^ (n + (k + 1) % n))
      return (a + (b - a) * f * f * (3 - 2 * f)) / 4294967296
    }
    const relief = .57 * band(9) + .28 * band(27) + .11 * band(count / 2) + .04 * band(count)
    const variation = scar.spell === 'moonfall' ? Math.tanh((relief - .5) * 5) : 2 * relief - 1
    const r = scar.destroyed ? radius * (.932 + .068 * variation) : radius
    const angle = turn * i / count
    return { x: x + r * Math.cos(angle), y: y + r * Math.sin(angle) }
  })
  outlines.set(scar, points)
  return points
}

export function scarDepth(scar: Scar, x: number, y: number) {
  const dx = x - scar.x, dy = y - scar.y
  const distance = Math.sqrt(dx * dx + dy * dy)
  if (!scar.destroyed || !distance) return scar.radius - distance
  const points = scarOutline(scar)
  const angle = Math.atan2(dy, dx)
  const i = Math.floor((angle < 0 ? angle + turn : angle) * points.length / turn) % points.length
  const a = points[i], b = points[(i + 1) % points.length]
  const u = b.x - a.x, v = b.y - a.y
  return ((x - a.x) * v - (y - a.y) * u) * distance / (dy * u - dx * v)
}

export function hitBy(scar: Scar, x: number, y: number) {
  const d = (x - scar.x) ** 2 + (y - scar.y) ** 2
  return d <= scar.radius ** 2 && (!scar.destroyed || d < (innerFraction * scar.radius) ** 2 || scarDepth(scar, x, y) >= -1e-8)
}

export function intersectsDisk(scar: Scar, x: number, y: number, radius: number) {
  const d = (x - scar.x) ** 2 + (y - scar.y) ** 2
  if (d > (scar.radius + radius) ** 2) return false
  if (!scar.destroyed || hitBy(scar, x, y)) return true
  const p = { x, y }
  return scarOutline(scar).some((a, i, points) => distanceToSegmentSquared(p, a, points[(i + 1) % points.length]) <= radius ** 2)
}

export function intersectsPolygon(scar: Scar, vertices: readonly Point[]) {
  let inside = false
  let a = vertices[vertices.length - 1]
  for (const b of vertices) {
    if (hitBy(scar, b.x, b.y)) return true
    if ((a.y > scar.y) !== (b.y > scar.y) && scar.x < a.x + (b.x - a.x) * (scar.y - a.y) / (b.y - a.y)) inside = !inside
    if (distanceToSegmentSquared(scar, a, b) <= scar.radius ** 2) {
      if (!scar.destroyed) return true
      const points = scarOutline(scar)
      let c = points[points.length - 1]
      for (const d of points) {
        const u = b.x - a.x, v = b.y - a.y, w = d.x - c.x, z = d.y - c.y
        const det = u * z - v * w
        if (det) {
          const t = ((c.x - a.x) * z - (c.y - a.y) * w) / det
          const s = ((c.x - a.x) * v - (c.y - a.y) * u) / det
          if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return true
        }
        c = d
      }
    }
    a = b
  }
  return inside
}

export function touches({ x, y, radius }: Point & { radius: number }, left: number, top: number, right: number, bottom: number) {
  return Math.max(0, left - x, x - right) ** 2 + Math.max(0, top - y, y - bottom) ** 2 <= radius ** 2
}

export function troopImpact(impact: Scar): Scar {
  return impact.ring ? { ...impact, destroyed: undefined, radius: impact.radius * 2 } : impact
}

export function hitByAny(impacts: readonly Scar[], x: number, y: number) {
  for (const impact of impacts) if (hitBy(impact, x, y)) return true
  return false
}
