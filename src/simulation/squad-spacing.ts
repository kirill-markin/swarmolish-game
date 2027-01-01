import type { Squad } from './formations.ts'

// Use the squad footprint to separate whole ranks. Individual steps still go
// through the usual terrain and collision checks.
const cell = 96
const row = 65536
const key = (group: Squad) => Math.floor(group.y / cell) * row + Math.floor(group.x / cell)
export const firingSectors = 10
const sectorAngle = 2 * Math.PI / firingSectors
const bearings = Array.from({ length: firingSectors }, (_, i) =>
  ({ x: Math.cos(i * sectorAngle), y: Math.sin(i * sectorAngle) }))
const preference = [0, 1, -1, 2, -2, 3, -3]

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
      if (group.formUntil !== undefined || group.width === 2) continue
      const { x, y, ux, uy, width, members } = group
      const rows = Math.ceil(members.length / width)
      const index = key(group)
      let forward = 0, sideways = 0
      for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
        const bucket = cells.get(index + r * row + c)
        if (!bucket) continue
        for (const other of bucket) {
          if (other === group) continue
          const dx = x - other.x, dy = y - other.y
          const along = dx * ux + dy * uy, across = dy * ux - dx * uy
          const depth = (rows + Math.ceil(other.members.length / other.width)) * 10 + 8
          const span = (width + other.width) * 8 + 6
          if (Math.abs(along) >= depth || Math.abs(across) >= span) continue
          if (Math.abs(along) * span > Math.abs(across) * depth) forward += Math.sign(along) * (depth - Math.abs(along))
          else sideways += Math.sign(across) * (span - Math.abs(across))
        }
      }
      const push = Math.max(-7, Math.min(5, forward * .72))
      const slide = Math.max(-8, Math.min(8, sideways * .72))
      shifts[i++] = ux * push - uy * slide
      shifts[i++] = uy * push + ux * slide
    }
    i = 0
    for (const group of squads) {
      if (group.formUntil !== undefined || group.width === 2) continue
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
