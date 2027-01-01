import { unitElevation } from '../world-core.ts'
import type { Point } from '../world.ts'
import type { District } from './civilians.ts'

export type BorderDefense = ReturnType<typeof borderDefense>

// Border attacks resolve against the victim's own district. Never add defenders
// to the summoned troop grid or allocate global IDs for a temporary target.
export function borderDefense(friendly: boolean, alert: () => void) {
  let rivals: District[] = []
  function connect(neighbors: readonly District[]) {
    rivals = neighbors.filter(n => n.military.friendly !== friendly)
  }

  function nearest(x: number, y: number, range: number, airborne?: boolean) {
    let best = Infinity, post = -1, district: District | undefined
    for (const other of rivals) {
      const dx = x - other.x, dy = y - other.y
      const { width, height } = other.military.bounds
      if (Math.abs(dx) > width / 2 + range || Math.abs(dy) > height / 2 + range) continue
      const targets = other.military.defenders
      if (!targets) continue
      for (const offset of targets.grid.within(targets.units, dx, dy, range)) {
        const guard = other.military.guards[offset / 2]
        if (!guard.hp || airborne !== undefined && !!guard.airborne !== airborne) continue
        const squared = (dx - guard.x) ** 2 + (dy - guard.y) ** 2
        if (squared >= best) continue
        best = squared
        post = offset / 2
        district = other
      }
    }
    if (!district) return
    alert()
    district.military.alert()
    const { military } = district
    const guard = military.guards[post]
    const elevation = unitElevation(military.specs[post].movement, guard.airborne)
    return { x: guard.x + district.x, y: guard.y + district.y, elevation,
      hit: (from: Point, amount?: number) => military.towerHit(post, { x: from.x - district.x, y: from.y - district.y }, amount) }
  }

  function blast({ x, y }: Point, range: number, damage: number, shell: boolean) {
    for (const other of rivals) {
      const targets = other.military.defenders
      if (!targets) continue
      const point = { x: x - other.x, y: y - other.y }
      for (const offset of targets.grid.within(targets.units, point.x, point.y, range, 'body').slice()) {
        if (!other.military.guards[offset / 2].airborne) other.military.towerHit(offset / 2, point, damage, !shell)
      }
    }
  }

  return { connect, nearest, blast, get rivals() { return rivals }, get active() { return !!rivals.length } }
}
