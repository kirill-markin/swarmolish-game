import { invalidSave, object } from './campaign-format.ts'
import { firstIdleTick } from './simulation/idle.ts'
import type { SavedHorde } from './simulation/resume-battle.ts'
import { stride } from './world-core.ts'

// Small formations cost less to store directly than to split into separate buffers.
const minimumTroops = 32
type Column = Float32Array | Uint32Array | Int32Array | Uint8Array | Int8Array

function compact<T extends Column>(values: T) {
  // Compare raw bits, including signed zero and NaN facing sentinels.
  const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength)
  const step = values.BYTES_PER_ELEMENT
  for (let i = step; i < bytes.length; i++) if (bytes[i] !== bytes[i - step]) return values
  return values.slice(0, 1) as T
}

function expand<T extends Column>(values: T, count: number): T {
  if (!ArrayBuffer.isView(values)) invalidSave('Missing troop column.')
  if (values.length === count) return values
  if (values.length !== 1) invalidSave('Invalid troop column length.')
  const ArrayType = values.constructor as new (length: number) => T
  return new ArrayType(count).fill(values[0]) as T
}

// Keep both position columns full. They bound the size of the restored army even for untrusted files.
function troopColumns(units: Float32Array) {
  if (units.length % stride) invalidSave('Incomplete troop row.')
  const result: Float32Array[] = []
  for (let k = 0; k < stride; k++) {
    const field = new Float32Array(units.length / stride)
    for (let i = 0; i < field.length; i++) field[i] = units[i * stride + k]
    result.push(k < 2 ? field : compact(field))
  }
  return result
}

function troopRows(fields: Float32Array[], count: number) {
  if (!Array.isArray(fields) || fields.length !== stride) invalidSave('Invalid troop columns.')
  for (const [k, field] of fields.entries()) {
    if (!(field instanceof Float32Array) || field.length !== count && (k < 2 || field.length !== 1)) invalidSave('Invalid troop field.')
  }
  const result = new Float32Array(count * stride)
  for (const [k, field] of fields.entries()) {
    for (let i = 0; i < count; i++) result[i * stride + k] = field.length === 1 ? field[0] : field[i]
  }
  return result
}

const home = { current: 0, offset: 1, absolute: 2 } as const

export function storeCountry(country: Float64Array) {
  if (country.length < minimumTroops * 6) return country
  if (country.length % 6) invalidSave('Incomplete open-country formation.')
  const count = country.length / 6
  const homes = new Uint8Array(count)
  const slots = new Uint32Array(count)
  const flags = new Uint32Array(count)
  let length = count * 2
  for (let i = 0; i < count; i++) {
    const k = i * 6
    slots[i] = country[k + 2]
    flags[i] = country[k + 5]
    if (slots[i] !== country[k + 2] || flags[i] !== country[k + 5]) return country
    if (!Object.is(country[k], country[k + 3]) || !Object.is(country[k + 1], country[k + 4])) {
      homes[i] = home.offset
      length += 2
    }
  }
  // Encode small offsets only when they reconstruct the original center exactly.
  const points = new Float64Array(length)
  let next = 0
  for (let i = 0; i < count; i++) {
    const k = i * 6
    points[next++] = country[k]
    points[next++] = country[k + 1]
    if (homes[i]) {
      const dx = country[k + 3] - country[k], dy = country[k + 4] - country[k + 1]
      if (Object.is(country[k] + dx, country[k + 3]) && Object.is(country[k + 1] + dy, country[k + 4])) {
        points[next++] = dx
        points[next++] = dy
      } else {
        homes[i] = home.absolute
        points[next++] = country[k + 3]
        points[next++] = country[k + 4]
      }
    }
  }
  return { homes, points, slots: compact(slots), flags: compact(flags) }
}

export type StoredCountry = ReturnType<typeof storeCountry>

export function readCountry(data: StoredCountry) {
  if (data instanceof Float64Array) return data
  if (!object(data) || !(data.homes instanceof Uint8Array) || !(data.points instanceof Float64Array)
    || !(data.slots instanceof Uint32Array) || !(data.flags instanceof Uint32Array)) invalidSave('Invalid open-country formation.')
  const { homes, points } = data
  const count = homes.length
  if (points.length < count * 2 || points.length > count * 4) invalidSave('Invalid open-country positions.')
  const slots = expand(data.slots, count)
  const flags = expand(data.flags, count)
  const country = new Float64Array(count * 6)
  let next = 0
  for (let i = 0; i < count; i++) {
    const k = i * 6
    country[k] = points[next++]
    country[k + 1] = points[next++]
    country[k + 2] = slots[i]
    if (homes[i] > home.absolute) invalidSave('Invalid open-country home encoding.')
    for (let axis = 0; axis < 2; axis++) {
      const current = country[k + axis]
      const value = homes[i] === home.current ? current : points[next++]
      country[k + 3 + axis] = homes[i] === home.offset ? current + value : value
    }
    country[k + 5] = flags[i]
  }
  if (next !== points.length) invalidSave('Invalid open-country home count.')
  return country
}

const shared = ['health', 'handles', 'shields', 'targets', 'movement', 'marchFacing', 'turnTicks'] as const

export function storeHorde(battle: SavedHorde) {
  if (battle.health.length < minimumTroops) return battle
  const { units, idlePosts, ...state } = battle
  for (const key of shared) Object.assign(state, { [key]: compact(state[key]) })
  // Keep the original resting centers so repeated reloads cannot move the formation.
  const posts = new Int32Array(idlePosts.positions.length / 2)
  for (let i = 0; i < posts.length; i++) posts[i] = idlePosts.times[i * 6]
  return { ...state, fields: troopColumns(units), posts, centers: idlePosts.positions }
}

export type StoredHorde = ReturnType<typeof storeHorde>

export function readHorde(data: StoredHorde): SavedHorde {
  if (!object(data)) invalidSave('Missing saved troops.')
  if ('units' in data) return data
  const { fields, posts, centers, ...state } = data
  if (!(state.troopIds instanceof Int32Array)) invalidSave('Invalid troop IDs.')
  const count = state.troopIds.length
  if (!(posts instanceof Int32Array) || !(centers instanceof Float32Array) || posts.length > count ||
    centers.length !== posts.length * 2) invalidSave('Invalid resting troops.')
  const units = troopRows(fields, count)
  for (const key of shared) Object.assign(state, { [key]: expand(state[key], count) })
  const times = new Int32Array(posts.length * 6)
  for (let i = 0; i < posts.length; i++) {
    times[i * 6] = posts[i]
    times[i * 6 + 1] = firstIdleTick(posts[i], state.tick)
  }
  return { ...state, units, idlePosts: { positions: centers, times, poses: new Uint8Array(centers.length), walks: new Map() } }
}
