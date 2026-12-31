import type { Street } from '../terrain.ts'
import type { GuardHome, Point } from '../world.ts'
import { squareKind, squarePoint } from './settlement-squares.ts'

type Route = NonNullable<GuardHome['patrol']>
type Clear = (a: Point, b: Point) => boolean
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function reach(lane: Street, limit: number, clear: Clear): Point | undefined {
  const { a, b } = lane
  const length = distance(a, b)
  for (let d = Math.min(length, limit); d >= 32; d -= 32) {
    const end = d === length ? b : squarePoint(lane, d / length, 0)
    if (clear(a, end)) return end
  }
}

// The whole width of a paved square is walkable. Leave the approaches on the centerline.
function circuit(lane: Street, size: number, clear: Clear): Route | undefined {
  const { a, b, radius } = lane
  if (!squareKind(lane)) return
  const length = distance(a, b)
  for (let d = Math.min(length, 200); d >= 60; d -= 24) {
    const t = d / length
    const offset = Math.min(radius - size - 6, d / 4)
    const loop: Route = [a, squarePoint(lane, t * .2, offset), squarePoint(lane, t * .8, offset), squarePoint(lane, t, 0),
      squarePoint(lane, t * .8, -offset), squarePoint(lane, t * .2, -offset)]
    if (loop.every((p, i) => clear(p, loop[(i + 1) % loop.length]))) return loop
  }
}

export function streetPatrol(lane: Street, lanes: readonly Street[], short: Point, size: number, seed: number, clear: Clear): Route {
  const loop = circuit(lane, size, clear)
  if (loop) return loop
  const { a, b } = lane
  if (seed % 3 === 0) {
    const length = Math.min(40 + (seed >>> 8) % 25, distance(a, short))
    return [a, squarePoint(lane, length / distance(a, b), 0)]
  }

  const end = reach(lane, 104 + seed % 97, clear)
  function turn(at: Point, previous: Point): Point | undefined {
    const exits = lanes.filter(l => l.a.x === at.x && l.a.y === at.y && distance(l.b, previous) > 1)
    for (let i = 0; i < exits.length; i++) {
      const next = reach(exits[(i + seed) % exits.length], 80 + (seed >>> 8) % 97, clear)
      if (next) return next
    }
  }

  // Retrace the same streets in reverse so a returning guard never cuts across a block.
  const next = end === b && turn(b, a)
  const other = turn(a, b)
  if (next && other) return [a, b, next, b, a, other]
  if (next) return [a, b, next, b]
  const far = end && distance(a, end) >= distance(a, short) + 16 ? end : short
  if (other) return [a, far, a, other]
  if (far === short) return [a, short]
  return [a, short, far, short]
}
