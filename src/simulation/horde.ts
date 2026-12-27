import { radius, stride, swingTicks, towerRadius, type Point, type Snapshot } from '../world.ts'

const spacing = 2 * radius
const contact = towerRadius + radius
const reach = contact + 3
const speed = 2.4
const cell = (x: number, y: number) => Math.floor(x / spacing) + 65536 * Math.floor(y / spacing)
const neighbors = [-65537, -65536, -65535, -1, 0, 1, 65535, 65536, 65537]
// The last pair clears a touching soldier while still getting closer to the keep.
const turns = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3, 1.47, -1.47].map(angle => [Math.cos(angle), Math.sin(angle)])

export function createHorde() {
  const grid = new Map<number, number[]>()
  let units = new Float32Array(256 * stride)
  let count = 0
  let tick = 0
  let hits = 0

  function free(x: number, y: number, self: number): boolean {
    if (x * x + y * y < contact * contact) return false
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
        bucket.splice(bucket.indexOf(i), 1)
        if (!bucket.length) grid.delete(previous)
      }
      const bucket = grid.get(next)
      if (bucket) bucket.push(i)
      else grid.set(next, [i])
    }
    units[i] = x
    units[i + 1] = y
  }

  function spawn(point: Point): void {
    const x = Math.fround(point.x)
    const y = Math.fround(point.y)
    if (!free(x, y, -1)) return
    const i = count * stride
    if (i === units.length) {
      const grown = new Float32Array(units.length * 2)
      grown.set(units)
      units = grown
    }
    place(i, x, y, null)
    units[i + 2] = Math.atan2(-y, -x)
    units[i + 3] = i % 12
    units[i + 4] = -1
    count++
  }

  function advance(): void {
    tick++
    for (let i = 0; i < count * stride; i += stride) {
      const x = units[i]
      const y = units[i + 1]
      const distance = Math.sqrt(x * x + y * y)
      if (distance <= reach) {
        units[i + 2] = Math.atan2(-y, -x)
        const attack = units[i + 4] < 0 ? (i / stride) % 6 : (units[i + 4] + 1) % swingTicks
        units[i + 4] = attack
        if (attack === 7) hits++
        continue
      }
      // A shared radial field is exact for an unobstructed circular target.
      const dx = -x * speed / distance
      const dy = -y * speed / distance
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

  function snapshot(buffer: ArrayBuffer | undefined): Snapshot {
    const data = buffer && buffer.byteLength >= units.byteLength ? new Float32Array(buffer) : new Float32Array(units.length)
    data.set(units.subarray(0, count * stride))
    return { data, count, hits, tick }
  }
  return { spawn, advance, snapshot }
}
