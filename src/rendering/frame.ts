import type { GameSnapshot, View } from '../world.ts'
import type { Race } from '../content/races.ts'
import { unitPageWidth } from './unit-sheet.ts'

// Outside the world bounds, but finite for the WebGL depth clamp.
export const backgroundDepth = -1e9

// Include the airborne Judge at full summon height, and its offset shadow.
export const depthMargin = 336
export const untinted = -1
export const exposed = 2
export const neutral = 3
export const reinforced = 4

export type StagingView = View & { uncropped?: boolean }

export type DistrictFrame = {
  id?: number
  race: Race
  sheet: ImageBitmap
  mountains?: ImageBitmap
  guards: GameSnapshot['guards']
  instances: Float32Array
  shadowStart: number
  structureShadowStart: number
  terrainStart: number
  sceneryStart: number
  profileEnd: number
  siteStart: number
  defenseEnd: number
  overlayStart: number
  end: number
  siteTargets: Int32Array
  countryStart: number
  staged: Float32Array
  feet: Float32Array
  targets: Int32Array
  count: number
}

// Sort indices, leaving the eight-float instances in place until the final upload.
// Stable radix passes preserve the order of attached parts at identical depths.
function depthOrder() {
  const bins = new Uint32Array(2048)
  let keys = new Uint32Array(0), order = new Uint32Array(0), scratch = new Uint32Array(0)
  return (feet: Float32Array, count: number) => {
    if (keys.length < count) {
      keys = new Uint32Array(count * 2)
      order = new Uint32Array(keys.length)
      scratch = new Uint32Array(keys.length)
    }
    const bits = new Uint32Array(feet.buffer, feet.byteOffset, count)
    let sorted = true
    for (let i = 0; i < count; i++) {
      // Flip the sign bit for positive floats and reverse the order for negative ones.
      keys[i] = bits[i] ^ ((bits[i] >> 31) | 0x80000000)
      if (i && keys[i] < keys[i - 1]) sorted = false
      order[i] = i
    }
    if (sorted) return order
    for (let shift = 0; shift < 32; shift += 11) {
      bins.fill(0)
      for (let i = 0; i < count; i++) bins[(keys[i] >>> shift) & 2047]++
      let start = 0
      for (let i = 0; i < bins.length; i++) {
        const size = bins[i]
        bins[i] = start
        start += size
      }
      for (let i = 0; i < count; i++) {
        const index = order[i]
        scratch[bins[(keys[index] >>> shift) & 2047]++] = index
      }
      const swap = order
      order = scratch
      scratch = swap
    }
    return order
  }
}

export function composeFrame() {
  const sort = depthOrder()
  let upload = new Float32Array(0), feet = new Float32Array(0)
  let owners = new Uint32Array(0)
  const starts: number[] = []
  const offsets: number[] = []
  const runs: number[] = []
  return (layers: DistrictFrame[], labels: readonly number[]) => {
    let count = 0, actors = 0
    for (const [i, layer] of layers.entries()) {
      starts[i] = count
      offsets[i] = actors - layer.shadowStart
      actors += layer.end - layer.shadowStart
      count += layer.count
    }
    const total = actors + count * 8 + labels.length
    if (upload.length < total) upload = new Float32Array(2 * total)
    if (feet.length < count) {
      feet = new Float32Array(count * 2)
      owners = new Uint32Array(feet.length)
    }
    for (const [i, layer] of layers.entries()) {
      upload.set(layer.instances.subarray(layer.shadowStart, layer.end), offsets[i] + layer.shadowStart)
      feet.set(layer.feet.subarray(0, layer.count), starts[i])
      owners.fill(i, starts[i], starts[i] + layer.count)
    }
    const order = sort(feet, count)
    // Troops use shared unit textures. Only scenery effects can require a sheet change.
    runs.length = 0
    let page = 0
    let end = actors
    for (let i = 0; i < count; i++) {
      const index = order[i], owner = owners[index]
      const layer = layers[owner], from = (index - starts[owner]) * 8
      if (layer.staged[from + 2] < unitPageWidth && layer.sheet !== layers[page].sheet) {
        runs.push(end, owner)
        page = owner
      }
      for (let j = 0; j < 8; j++) upload[end++] = layer.staged[from + j]
    }
    upload.set(labels, end)
    return { layers, upload, offsets, actors, end, total, runs, order, owners, starts, count }
  }
}

export type SceneFrame = ReturnType<ReturnType<typeof composeFrame>>
