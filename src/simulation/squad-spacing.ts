import type { BattleUnit } from '../content/creatures.ts'
import type { Point } from '../world.ts'
import { stride } from '../world-core.ts'
import type { Squad } from './formations.ts'
import type { createGrid } from './grid.ts'
import type { createDefenseRoutes } from './siege.ts'
import { combatRole, role } from './tactics.ts'

export const looseSpacing: Partial<Record<number, number>> = {
  [role.medic]: 24, [role.ram]: 48, [role.catapult]: 56,
}

// Keep the individual route and target. Only nudge a moving unit sideways
// when there is space along its next leg.
export function spreadSupport(grid: ReturnType<typeof createGrid>) {
  return (spec: BattleUnit, units: Float32Array, i: number, aim: Point, routes: ReturnType<typeof createDefenseRoutes>) => {
    const spacing = looseSpacing[combatRole(spec)]
    if (!spacing || units[i + 3] < 0) return
    const x = units[i], y = units[i + 1]
    const dx = aim.x - x, dy = aim.y - y
    const length = Math.hypot(dx, dy)
    if (length < spec.body.radius) return
    const ux = dx / length, uy = dy / length
    let push = 0
    for (const j of grid.within(units, x, y, spacing)) {
      if (j === i || units[j + 5] !== spec.id) continue
      const rx = x - units[j], ry = y - units[j + 1]
      const side = ry * ux - rx * uy
      push += Math.sign(side || i - j) * (spacing - Math.hypot(rx, ry))
    }
    if (!push) return
    const lead = Math.min(16, length)
    const slide = Math.max(-lead, Math.min(lead, 4 * push))
    const next = { x: x + ux * lead - uy * slide, y: y + uy * lead + ux * slide }
    // Let the queue straighten before the first unit reaches the choke point.
    const look = Math.min(2 * spacing, length)
    if (!routes.clear(x, y, { x: x + ux * look, y: y + uy * look }, spacing / 2)) return
    if (routes.clear(x, y, next, spec.body.radius)) return next
  }
}

// Use the squad footprint to separate whole ranks. Individual steps still go
// through the usual terrain and collision checks.
const cell = 192
const row = 65536
const key = (group: Squad) => Math.floor(group.y / cell) * row + Math.floor(group.x / cell)
const fixed = (group: Squad) => group.formUntil !== undefined || (group.width === 2 && group.members.length > 2)
export const firingSectors = 10
const sectorAngle = 2 * Math.PI / firingSectors
const bearings = Array.from({ length: firingSectors }, (_, i) =>
  ({ x: Math.cos(i * sectorAngle), y: Math.sin(i * sectorAngle) }))
// Wide firing lines can overlap in adjacent sectors. Fill the gaps last.
const preference = [0, 2, -2, 3, -3, 1, -1]

// Each building needs just a bit mask of reserved approaches. Leave the far
// side unsearched so a full line never sends a squad around the entire town.
export function firingBearing(reserved: Map<number, number>, group: Squad, ux: number, uy: number) {
  if (group.sector === undefined) {
    const mask = reserved.get(group.target) ?? 0
    const nearest = Math.round(Math.atan2(uy, ux) / sectorAngle)
    for (const shift of preference) {
      const sector = (nearest + firingSectors + shift) % firingSectors
      if (mask & (1 << sector)) continue
      group.sector = sector
      reserved.set(group.target, mask | (1 << sector))
      break
    }
  }
  if (group.sector !== undefined) return bearings[group.sector]
}

export function createSquadSpacing() {
  const cells = new Map<number, Squad[]>()
  const pool: Squad[][] = []
  let shifts = new Float32Array(0)

  return (squads: Set<Squad>) => {
    if (shifts.length < squads.size * 2) shifts = new Float32Array(squads.size * 4)
    for (const group of squads) {
      const index = key(group)
      let bucket = cells.get(index)
      if (!bucket) cells.set(index, bucket = pool.pop() ?? [])
      bucket.push(group)
    }

    // Measure against the same positions throughout the pass. A firing line
    // holds its ground, and columns give priority to the passage.
    let i = 0
    for (const group of squads) {
      if (fixed(group)) continue
      const { x, y, ux, uy, width, members } = group
      const rows = Math.ceil(members.length / width)
      const half = group.pattern.spacing / 2
      const index = key(group)
      let forward = 0, sideways = 0
      for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
        const bucket = cells.get(index + r * row + c)
        if (!bucket) continue
        for (const other of bucket) {
          if (other === group) continue
          const dx = x - other.x, dy = y - other.y
          const along = dx * ux + dy * uy, across = dy * ux - dx * uy
          const otherHalf = other.pattern.spacing / 2
          const depth = rows * (half + 2) + Math.ceil(other.members.length / other.width) * (otherHalf + 2) + 8
          const span = width * half + other.width * otherHalf + 6
          if (Math.abs(along) >= depth || Math.abs(across) >= span) continue
          if (Math.abs(along) * span > Math.abs(across) * depth) forward += Math.sign(along) * (depth - Math.abs(along))
          else sideways += Math.sign(across) * (span - Math.abs(across))
        }
      }
      const push = Math.max(-half * .85, Math.min(half * .65, forward * .8))
      const slide = Math.max(-half, Math.min(half, sideways * .85))
      shifts[i++] = ux * push - uy * slide
      shifts[i++] = uy * push + ux * slide
    }
    i = 0
    for (const group of squads) {
      if (fixed(group)) continue
      group.x += shifts[i++]
      group.y += shifts[i++]
    }
    for (const bucket of cells.values()) {
      bucket.length = 0
      pool.push(bucket)
    }
    cells.clear()
  }
}
