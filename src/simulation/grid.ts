import { radius } from '../world.ts'

const spacing = 2 * radius
const cell = (position: number) => Math.floor(position / spacing)
// Interleave positive and negative coordinates so the grid can grow beyond either map edge.
const index = (n: number) => n < 0 ? -2 * n - 1 : 2 * n
const slot = (position: number) => index(cell(position))

export function createGrid() {
  const rows: number[][][] = []
  const emptyBuckets: number[][] = []
  const nearby: number[] = []

  function remove(units: Float32Array, i: number): void {
    const row = rows[slot(units[i + 1])]
    const key = slot(units[i])
    const bucket = row[key]
    bucket[bucket.indexOf(i)] = bucket[bucket.length - 1]
    bucket.pop()
    if (!bucket.length) {
      delete row[key]
      emptyBuckets.push(bucket)
    }
  }

  function insert(units: Float32Array, i: number, x: number, y: number): void {
    const row = (rows[slot(y)] ??= [])
    const key = slot(x)
    let bucket = row[key]
    if (!bucket) {
      bucket = emptyBuckets.pop() ?? []
      row[key] = bucket
    }
    bucket.push(i)
    units[i] = x
    units[i + 1] = y
  }

  function move(units: Float32Array, i: number, x: number, y: number): void {
    if (cell(units[i]) !== cell(x) || cell(units[i + 1]) !== cell(y)) {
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
      const bucket = rows[slot(units[last + 1])][slot(units[last])]
      bucket[bucket.indexOf(last)] = i
    }
  }

  function free(units: Float32Array, x: number, y: number, self: number): boolean {
    const col = cell(x), row = cell(y)
    for (let r = row - 1; r <= row + 1; r++) {
      const buckets = rows[index(r)]
      if (!buckets) continue
      for (let c = col - 1; c <= col + 1; c++) {
        const bucket = buckets[index(c)]
        if (!bucket) continue
        for (const i of bucket) {
          if (self === i) continue
          const dx = x - units[i]
          const dy = y - units[i + 1]
          if (dx * dx + dy * dy < spacing * spacing) return false
        }
      }
    }
    return true
  }

  // A strike can remove soldiers while iterating. Collect offsets before mutating buckets.
  function within(units: Float32Array, x: number, y: number, range: number): number[] {
    nearby.length = 0
    const left = cell(x - range)
    const right = cell(x + range)
    const bottom = cell(y + range)
    for (let row = cell(y - range); row <= bottom; row++) {
      const buckets = rows[index(row)]
      if (!buckets) continue
      for (let col = left; col <= right; col++) {
        const bucket = buckets[index(col)]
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
