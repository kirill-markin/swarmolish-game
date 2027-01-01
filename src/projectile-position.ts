import { bolt } from './content/battle-rules.ts'
import { bombard } from './content/bombard.ts'
import { archer } from './content/creatures.ts'
import type { Arrow, Bolt, Point, Shell } from './world.ts'

function position(from: Point, x: number, y: number, t: number): Point {
  return { x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t }
}

export function arrowPosition(shot: Arrow, tick: number): Point {
  const flight = shot.flightTicks ?? archer.attacks[0].flightTicks
  return position(shot, shot.toX, shot.toY, 1 - (shot.impact - tick) / flight)
}

export function boltPosition(shot: Bolt, tick: number): Point {
  return position(shot, shot.toX, shot.toY, 1 - (shot.impact - tick) / bolt.flightTicks)
}

export function shellPosition(shot: Shell, tick: number, origin: Point): Point {
  return position(origin, shot.x, shot.y, 1 - (shot.impact - tick) / bombard.flightTicks)
}
