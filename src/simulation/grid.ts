import { radius } from '../world.ts'

const spacing = 2 * radius
const axis = 65536
const cell = (x: number, y: number) => Math.floor(x / spacing) + axis * Math.floor(y / spacing)
const neighbors = [-axis - 1, -axis, -axis + 1, -1, 0, 1, axis - 1, axis, axis + 1]

export function createGrid() {
  const grid = new Map<number, number[]>()
  const emptyBuckets: number[][] = []
  const nearby: number[] = []

  function remove(units: Float32Array, i: number): void {
    const key = cell(units[i], units[i + 1])
    const bucket = grid.get(key)!
    bucket[bucket.indexOf(i)] = bucket[bucket.length - 1]
    bucket.pop()
    if (!bucket.length) {
      grid.delete(key)
      emptyBuckets.push(bucket)
    }
  }

  function insert(units: Float32Array, i: number, x: number, y: number): void {
    const key = cell(x, y)
    let bucket = grid.get(key)
    if (!bucket) {
      bucket = emptyBuckets.pop() ?? []
      grid.set(key, bucket)
    }
    bucket.push(i)
    units[i] = x
    units[i + 1] = y
  }

  function move(units: Float32Array, i: number, x: number, y: number): void {
    if (cell(units[i], units[i + 1]) !== cell(x, y)) {
      remove(units, i)
      insert(units, i, x, y)
    } else {
      units[i] = x
      units[i + 1] = y
    }
  }

  function compact(units: Float32Array, i: number, last: number): void {
    remove(units, i)
    if (last !== i) {
      const bucket = grid.get(cell(units[last], units[last + 1]))!
      bucket[bucket.indexOf(last)] = i
    }
  }

  function free(units: Float32Array, x: number, y: number, self: number): boolean {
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

  // A strike can remove soldiers while iterating. Collect offsets before mutating buckets.
  function within(units: Float32Array, x: number, y: number, range: number): number[] {
    nearby.length = 0
    if (!grid.size) return nearby
    const left = Math.floor((x - range) / spacing)
    const right = Math.floor((x + range) / spacing)
    const bottom = Math.floor((y + range) / spacing)
    for (let row = Math.floor((y - range) / spacing); row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const bucket = grid.get(col + axis * row)
        if (!bucket) continue
        for (const i of bucket) {
          const dx = x - units[i]
          const dy = y - units[i + 1]
          if (dx * dx + dy * dy <= range * range) nearby.push(i)
        }
      }
    }
    return nearby
  }

  return { insert, move, compact, free, within }
}
