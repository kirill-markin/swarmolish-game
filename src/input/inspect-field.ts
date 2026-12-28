import type { UnitId } from '../content/units.ts'

export type FieldSubject =
  | { kind: 'tool', tool: UnitId }
  | { kind: 'defender', index: number }
  | { kind: 'site', index: number }

export type FieldFrame = Readonly<{
  instances: Float32Array
  terrainStart: number
  sceneryStart: number
  siteStart: number
  actorStart: number
  staged: Float32Array
  rows: Int32Array
  links: Int32Array
  actorTargets: Int32Array
  siteTargets: Int32Array
}>

type Opaque = (u: number, v: number) => boolean

export function inspectField(x: number, y: number, frame: FieldFrame, depthMargin: number, opaque: Opaque): FieldSubject | undefined {
  const { instances, terrainStart, sceneryStart, siteStart, actorStart, staged, rows, links, actorTargets, siteTargets } = frame
  x = Math.floor(x) + .5
  y = Math.floor(y) + .5
  function covers(buffer: Float32Array, offset: number, sample: Opaque | undefined): boolean {
    const dx = x - buffer[offset], dy = y - buffer[offset + 1]
    return dx >= 0 && dy >= 0 && dx < buffer[offset + 4] && dy < buffer[offset + 5]
      && (!sample || sample(buffer[offset + 2] + Math.floor(dx), buffer[offset + 3] + Math.floor(dy)))
  }

  // Both actor passes paint over scenery. Even a covered troop can be visible through its tint.
  for (let row = rows.length - 1; row >= 0; row--) {
    for (let i = rows[row]; i !== -1; i = links[i]) {
      const target = actorTargets[i]
      if (target && covers(staged, i * 8, opaque)) {
        return target > 0 ? { kind: 'tool', tool: (target - 1) as UnitId } : { kind: 'defender', index: -target - 1 }
      }
    }
  }

  let front = -1
  let nearest = -Infinity
  const depth = (offset: number) => Math.max(-depthMargin, Math.min(rows.length - depthMargin, instances[offset + 6]))
  for (let i = actorStart - 8; i >= sceneryStart; i -= 8) {
    const row = depth(i)
    if (row <= nearest || !covers(instances, i, opaque)) continue
    front = i
    nearest = row
  }
  if (front < siteStart) return
  for (let i = terrainStart; i < sceneryStart; i += 8) {
    if (depth(i) > nearest && covers(instances, i, undefined)) return
  }
  return { kind: 'site', index: siteTargets[(front - siteStart) / 8] }
}
