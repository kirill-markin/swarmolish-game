import { westernTrail } from '../generation/western-trail.ts'
import { random } from '../random.ts'
import { projection } from '../world-core.ts'
import type { Level, Point, View } from '../world.ts'

function legacyEntrance(level: Level, view: View) {
  const north = (view.cy + 14) / projection
  const west = view.cx + 24
  const east = view.w - view.cx + 24
  const diagonal = level.version === 22
  const side = diagonal ? east < north : north > 510 && west < north
  const distance = diagonal ? Math.min(760, Math.max(166, Math.min(north, east)))
    : Math.min(1100, Math.max(395, side ? west : north))
  function position(k: number, n: number): Point {
    const offset = (n % 60) * (n % 2 ? 1 : -1)
    const across = level.guards[k].x + offset * 8
    const depth = distance + Math.floor(k / 10) * 14 + Math.floor(n / 60) * 9
    const x = diagonal ? depth + (side ? 0 : across) : side ? -depth : across
    const y = diagonal ? -depth + (side ? across : 0) : side ? across : -depth
    return { x, y }
  }
  return { position, waypoint: undefined, course: undefined }
}

export function raidEntrance(level: Level, view: View, offsets: (number | undefined)[]) {
  if (level.version < 23) return legacyEntrance(level, view)
  const trail = westernTrail(level.seed)
  const roll = random(level.seed)
  const depth = 125
  const distance = Math.min(-trail.at(-1)!.x - depth, Math.max(200, view.cx + 24))

  function roadY(x: number) {
    const index = x / trail[1].x
    const i = Math.floor(index)
    return trail[i].y + (trail[i + 1].y - trail[i].y) * (index - i)
  }

  function position(k: number, attempt: number): Point {
    const x = -distance - roll(depth)
    const spread = 26 + Math.floor(attempt / 60) * 3
    const offset = roll(2 * spread + 1) - spread
    offsets[k] = offset
    return { x, y: roadY(x) + offset }
  }

  function waypoint(k: number, guard: Point, enemy: Point | undefined): Point | undefined {
    const offset = offsets[k]
    if (offset === undefined) return
    // Once a Peasant breaks away to fight, it must not return to the trail between targets.
    if (guard.x >= -80 || enemy && Math.hypot(enemy.x - guard.x, enemy.y - guard.y) < 110) {
      offsets[k] = undefined
      return
    }
    const x = guard.x + 30
    return { x, y: roadY(x) + offset }
  }
  function course(from: number): Point {
    const x = Math.min(0, from + 84)
    return { x, y: roadY(x) }
  }
  return { position, waypoint, course }
}
