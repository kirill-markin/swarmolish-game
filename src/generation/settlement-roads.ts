import type { Point } from '../world.ts'
import type { RoadPiece, RoadSurface } from './world-network.ts'

export type Approach = Point & { radius: number, surface: RoadSurface }

// Keep regional geometry in world space, including the phase of a split paved road.
// Both ends of a passing chord can land in the same piece.
export function clipSettlementRoads(site: Point, edge: number, pieces: readonly RoadPiece[]) {
  const roads: RoadPiece[] = []
  const approaches: Approach[] = []
  for (const piece of pieces) {
    const { a, b, radius, surface } = piece
    const x = a.x - site.x, y = a.y - site.y
    const dx = b.x - a.x, dy = b.y - a.y
    const length2 = dx * dx + dy * dy
    const dot = x * dx + y * dy
    const discriminant = edge * edge * length2 - (x * dy - y * dx) ** 2
    if (discriminant <= 0) {
      roads.push(piece)
      continue
    }
    const root = Math.sqrt(discriminant)
    const start = (-dot - root) / length2, end = (-dot + root) / length2
    const cut = (t: number) => {
      const p = { x: a.x + dx * t, y: a.y + dy * t }
      approaches.push({ x: p.x - site.x, y: p.y - site.y, radius, surface })
      return p
    }
    if (start >= 1 || end <= 0) {
      roads.push(piece)
    } else {
      if (start >= 0) {
        const point = cut(start)
        if (start > 0) roads.push({ ...piece, b: point })
      }
      if (end <= 1) {
        const point = cut(end)
        if (end < 1) roads.push(piece.surface === 'paving'
          ? { ...piece, a: point, offset: piece.offset + end * Math.sqrt(length2) }
          : { ...piece, a: point })
      }
    }
  }
  return { roads, approaches }
}
