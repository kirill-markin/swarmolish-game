import { tile, type Street } from '../terrain.ts'
import type { Level, Point } from '../world.ts'
import { identity } from './campaign-base.ts'
import { westernTrail } from './western-trail.ts'
import { approachMargin } from './settlement-size.ts'
import type { RoadPiece, RoadSurface } from './world-network.ts'

export function dryStreet({ a, b, radius }: Street, clear: (point: Point, margin: number) => boolean) {
  const steps = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / tile)
  for (let i = 0; i <= steps; i++) {
    const p = { x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }
    if (!clear(p, radius + tile)) return false
  }
  return true
}

// For recorded streets the clipping circle is recoverable from the saved crop.
export function settlementEdge({ width }: Pick<Level, 'width'>) {
  return width / 2 - approachMargin
}

export type Approach = Point & { radius: number, surface: RoadSurface }

// Keep regional geometry in world space, including the phase of a split paved road.
// Both ends of a passing chord can land in the same piece.
export function clipSettlementRoads(site: Point, edge: number, pieces: readonly RoadPiece[]) {
  const roads: RoadPiece[] = []
  const approaches: Approach[] = []
  for (const piece of pieces) {
    if (piece.local) {
      roads.push(piece)
      continue
    }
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

type Opening = readonly [east: Point, bend: Point, west: Point]
export type RoadBounds = { origin: Point, width: number, height: number, opening?: Opening }

export function legacyOpening(seed: number, id: number, level: Level): Opening | undefined {
  if (level.version !== 16 && level.version !== 17) return
  const trail = level.terrain?.trail
  if (!trail || (id !== 0 && id !== identity(-1, 0))) return
  // Both recorded approaches meet the seeded trail at the same bend between
  // crops. The village's level seed differs from the world seed.
  const join = westernTrail(seed).find(p => p.x < -576 && p.y <= 48)!
  if (id === 0) {
    const a = trail[0], b = trail.at(-1)
    if (a?.x === 0 && a.y === 48 && b?.x === -576 && b.y === 48) return [a, b, join]
  } else if (trail.some(p => p.x === level.width / 2 && p.y === 0)) {
    return [join, { x: -720, y: 48 }, { x: -1152, y: 48 }]
  }
}

export function savedRoadBounds(seed: number, site: Point & { id: number }, level: Level): RoadBounds {
  const { width, height } = level
  return { origin: { x: site.x, y: site.y }, width, height, opening: legacyOpening(seed, site.id, level) }
}

export function openingRoads(roads: readonly RoadPiece[], [east, bend, west]: Opening) {
  const dirt = { radius: 11, surface: 'dirt' as const, bridge: false }
  return [{ ...dirt, a: east, b: bend }, { ...dirt, a: bend, b: west },
    ...roads.filter(p => p.surface !== 'trail' || p.b.x >= east.x || p.a.x <= west.x)]
}

export function inRoadBounds({ origin, width, height }: RoadBounds, p: Point) {
  return Math.abs(p.x - origin.x) <= width / 2 && Math.abs(p.y - origin.y) <= height / 2
}

// An old arena owns a rectangle, including its corners. Keep both exterior
// portions when a neighboring street crosses the whole recorded crop.
export function outsideRoadBounds(bounds: RoadBounds, piece: RoadPiece): RoadPiece[] {
  const { a, b } = piece
  const dx = b.x - a.x, dy = b.y - a.y
  let start = 0, end = 1
  for (const axis of ['x', 'y'] as const) {
    const half = (axis === 'x' ? bounds.width : bounds.height) / 2
    const from = a[axis] - bounds.origin[axis], delta = b[axis] - a[axis]
    if (!delta) {
      if (Math.abs(from) > half) return [piece]
      continue
    }
    const u = (-half - from) / delta, v = (half - from) / delta
    start = Math.max(start, Math.min(u, v))
    end = Math.min(end, Math.max(u, v))
    if (start >= end) return [piece]
  }
  const point = (t: number) => ({ x: a.x + dx * t, y: a.y + dy * t })
  const roads: RoadPiece[] = []
  if (start > 0) roads.push({ ...piece, b: point(start) })
  if (end < 1) roads.push(piece.surface === 'paving'
    ? { ...piece, a: point(end), offset: piece.offset + end * Math.hypot(dx, dy) }
    : { ...piece, a: point(end) })
  return roads
}

export type RoadCut = { origin: Point, edge: number } | RoadBounds

// Never join the two sides of a removed chord.
export function regionalLines(points: readonly Point[], cuts: readonly RoadCut[]) {
  if (points[0]?.x === 0 && points[0].y === 0) {
    for (const cut of cuts) {
      if (!('opening' in cut) || !cut.opening) continue
      const [east, , west] = cut.opening
      points = [...points.filter(p => p.x > east.x), ...cut.opening, ...points.filter(p => p.x < west.x)]
    }
  }
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  let pieces: RoadPiece[] = []
  for (const [i, p] of points.entries()) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
    if (i) pieces.push({ a: points[i - 1], b: p, radius: 0, surface: 'dirt', bridge: false })
  }
  for (const cut of cuts) {
    const { x, y } = cut.origin
    const radius = 'edge' in cut ? cut.edge : Math.max(cut.width, cut.height) / 2
    if (x + radius < left || x - radius > right || y + radius < top || y - radius > bottom) continue
    pieces = 'edge' in cut ? clipSettlementRoads(cut.origin, cut.edge, pieces).roads
      : pieces.flatMap(p => outsideRoadBounds(cut, p))
  }
  const lines: Point[][] = []
  for (const { a, b } of pieces) {
    if (lines.at(-1)?.at(-1) !== a) lines.push([a])
    lines.at(-1)!.push(b)
  }
  return lines
}
