import { radius } from '../world-core.ts'

const spacing = 2 * radius
const cell = (position: number) => Math.floor(position / spacing)
// Interleave positive and negative coordinates so the grid can grow beyond either map edge.
const index = (n: number) => n < 0 ? -2 * n - 1 : 2 * n
const slot = (position: number) => index(cell(position))

type UnitFootprints = Readonly<{
  radiusAt: (offset: number) => number
  maxRadius: () => number
  standardOnly: () => boolean
  airborne?: (offset: number) => boolean
  transparent?: (offset: number) => boolean
}>

export function createGrid(footprints?: UnitFootprints) {
  const rows: number[][][] = []
  const emptyBuckets: number[][] = []
  const nearby: number[] = []
  const inAir = (offset: number) => footprints?.airborne?.(offset) === true
  // Colossi stay in the combat grid, but don't occupy a lane or a gate.
  const transparent = (offset: number) => footprints?.transparent?.(offset) === true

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

  function blocker(units: Float32Array, x: number, y: number, self: number, footprint?: number, layer?: 'air'): number {
    const size = footprint ?? radius
    const max = footprints?.maxRadius() ?? radius
    const ordinary = size === radius && (footprints?.standardOnly() ?? true)
    const left = ordinary ? cell(x) - 1 : cell(x - size - max)
    const right = ordinary ? left + 2 : cell(x + size + max)
    const top = ordinary ? cell(y) - 1 : cell(y - size - max)
    const bottom = ordinary ? top + 2 : cell(y + size + max)
    for (let r = top; r <= bottom; r++) {
      const buckets = rows[index(r)]
      if (!buckets) continue
      for (let c = left; c <= right; c++) {
        const bucket = buckets[index(c)]
        if (!bucket) continue
        for (const i of bucket) {
          if (self === i) continue
          const dx = x - units[i]
          const dy = y - units[i + 1]
          const contact = ordinary ? spacing : size + (footprints?.radiusAt(i) ?? radius)
          if (dx * dx + dy * dy < contact * contact && inAir(i) === (layer === 'air') && !transparent(i)) return i
        }
      }
    }
    return -1
  }

  // A strike can remove soldiers while iterating. Collect offsets before mutating buckets.
  function within(units: Float32Array, x: number, y: number, range: number, edge?: 'body' | 'placement'): number[] {
    nearby.length = 0
    const varied = edge && footprints && !footprints.standardOnly()
    const base = edge ? range + radius : range
    const search = varied ? range + footprints.maxRadius() : base
    const left = cell(x - search)
    const right = cell(x + search)
    const bottom = cell(y + search)
    for (let row = cell(y - search); row <= bottom; row++) {
      const buckets = rows[index(row)]
      if (!buckets) continue
      for (let col = left; col <= right; col++) {
        const bucket = buckets[index(col)]
        if (!bucket) continue
        for (const i of bucket) {
          const dx = x - units[i]
          const dy = y - units[i + 1]
          const contact = varied ? range + footprints.radiusAt(i) : base
          const squared = dx * dx + dy * dy
          if (edge === 'placement' ? squared < contact * contact && !inAir(i) && !transparent(i) : squared <= contact * contact) nearby.push(i)
        }
      }
    }
    return nearby
  }

  return { insert, move, remove, compact, blocker, within, inAir, transparent }
}
