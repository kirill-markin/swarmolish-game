import { radius, stride, swingTicks, towerRadius, type GameSnapshot, type Level, type Point } from '../world.ts'

const spacing = 2 * radius
const contact = towerRadius + radius
const reach = contact + 3
const speed = 2.4
const cell = (x: number, y: number) => Math.floor(x / spacing) + 65536 * Math.floor(y / spacing)
const neighbors = [-65537, -65536, -65535, -1, 0, 1, 65535, 65536, 65537]
// The last pair clears a touching soldier while still getting closer to the keep.
const turns = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3, 1.47, -1.47].map(angle => [Math.cos(angle), Math.sin(angle)])

export function createHorde({ buildings }: Level, sessionId: number) {
  const hp = buildings.map(b => b.maxHp)
  let remaining = buildings.length
  const grid = new Map<number, number[]>()
  const emptyBuckets: number[][] = []
  let units = new Float32Array(256 * stride)
  let targets = new Uint8Array(units.length / stride)
  let count = 0
  let tick = 0
  let hits = 0

  function nearest(x: number, y: number): number {
    let target = -1
    let best = Infinity
    for (let k = 0; k < buildings.length; k++) {
      if (!hp[k]) continue
      const dx = buildings[k].x - x
      const dy = buildings[k].y - y
      const squared = dx * dx + dy * dy
      if (squared < best) {
        best = squared
        target = k
      }
    }
    return target
  }

  function free(x: number, y: number, self: number): boolean {
    for (let k = 0; k < buildings.length; k++) {
      if (!hp[k]) continue
      const dx = buildings[k].x - x
      const dy = buildings[k].y - y
      if (dx * dx + dy * dy < contact * contact) return false
    }
    const key = cell(x, y)
    for (const offset of neighbors) {
      const bucket = grid.get(key + offset)
      if (!bucket) continue
      for (const i of bucket) {
        if (self === i) continue
        const dx = x - units[i]
        const dy = y - units[i + 1]
        if (dx * dx + dy * dy < spacing * spacing) return false
      }
    }
    return true
  }

  function place(i: number, x: number, y: number, previous: number | null): void {
    const next = cell(x, y)
    if (previous !== next) {
      if (previous !== null) {
        const bucket = grid.get(previous)!
        bucket[bucket.indexOf(i)] = bucket[bucket.length - 1]
        bucket.pop()
        if (!bucket.length) {
          grid.delete(previous)
          emptyBuckets.push(bucket)
        }
      }
      let bucket = grid.get(next)
      if (!bucket) {
        bucket = emptyBuckets.pop() ?? []
        grid.set(next, bucket)
      }
      bucket.push(i)
    }
    units[i] = x
    units[i + 1] = y
  }

  function spawn(point: Point): void {
    if (!remaining) return
    const x = Math.fround(point.x)
    const y = Math.fround(point.y)
    if (!free(x, y, -1)) return
    const i = count * stride
    if (i === units.length) {
      const grown = new Float32Array(units.length * 2)
      grown.set(units)
      units = grown
      const next = new Uint8Array(units.length / stride)
      next.set(targets)
      targets = next
    }
    place(i, x, y, null)
    targets[count] = nearest(x, y)
    const target = buildings[targets[count]]
    units[i + 2] = Math.atan2(target.y - y, target.x - x)
    units[i + 3] = i % 12
    units[i + 4] = -1
    count++
  }

  function advance(): void {
    if (!remaining) return
    tick++
    for (let i = 0; i < count * stride; i += stride) {
      const x = units[i]
      const y = units[i + 1]
      // Check one quarter of the moving horde per tick, but react to a fallen keep immediately.
      const index = i / stride
      let target = targets[index]
      if (!hp[target] || (units[i + 4] < 0 && (index + tick) % 4 === 0)) {
        target = targets[index] = nearest(x, y)
      }
      const tx = buildings[target].x - x
      const ty = buildings[target].y - y
      const distance = Math.sqrt(tx * tx + ty * ty)
      if (distance <= reach) {
        units[i + 2] = Math.atan2(ty, tx)
        const attack = units[i + 4] < 0 ? (i / stride) % 6 : (units[i + 4] + 1) % swingTicks
        units[i + 4] = attack
        if (attack === 7) {
          hits++
          hp[target]--
          if (!hp[target]) remaining--
          if (!remaining) return
        }
        continue
      }
      // Generated keeps have disjoint attack ranges. Moving always starts a fresh swing.
      units[i + 4] = -1
      const dx = tx * speed / distance
      const dy = ty * speed / distance
      const side = i % 2 ? 1 : -1
      for (const [cos, sin] of turns) {
        const nx = Math.fround(x + dx * cos - dy * sin * side)
        const ny = Math.fround(y + dy * cos + dx * sin * side)
        if (!free(nx, ny, i)) continue
        place(i, nx, ny, cell(x, y))
        units[i + 2] = Math.atan2(ny - y, nx - x)
        units[i + 3] = (units[i + 3] + speed) % 12
        break
      }
    }
  }

  function snapshot(buffer: ArrayBuffer | undefined): GameSnapshot {
    const storage = buffer?.byteLength === units.byteLength ? new Float32Array(buffer) : new Float32Array(units.length)
    // Copy the zeroed tail too, since the entire buffer travels between sessions.
    storage.set(units)
    return { sessionId, hp: hp.slice(), data: storage.subarray(0, count * stride), count, hits, tick }
  }
  return { spawn, advance, snapshot, get cleared() { return remaining === 0 } }
}
