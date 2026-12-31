import type { WorldSurface } from '../generation/world-network.ts'
import { projection } from '../world.ts'
import type { Grain } from './contour.ts'

// Grain is linear between lattice columns. Reuse their endpoints along each row.
export function rowGrain(noise: Grain, step: number) {
  if (step > 8) return noise
  let col = NaN, row = NaN, a = 0, b = 0
  return (x: number, y: number) => {
    const i = Math.floor(x)
    if (i !== col || y !== row) {
      a = i === col + 1 && y === row ? b : noise(i, y)
      b = noise(i + 1, y)
      col = i
      row = y
    }
    return a + (b - a) * (x - i)
  }
}

function fields(length: number) {
  const field = () => new Float32Array(length)
  return {
    water: field(), elevation: field(), moisture: field(), temperature: field(),
    heatMap: field(), fireMap: field(), forest: field(), fold: field(), roadMap: field(),
  }
}

export function terrainScratch() {
  let samples: ReturnType<typeof fields> | undefined
  return (length: number) => {
    if (!samples || samples.water.length < length) samples = fields(length)
    // Sea and distant samples skip some fields, which must read as zero.
    else for (const field of Object.values(samples)) field.fill(0, 0, length)
    return samples
  }
}

// The atlas and battle share the same world-aligned lattice. Climate and
// drainage change slowly compared with the blades of grass and water ripples.
export function sampleTerrain(world: WorldSurface, left: number, top: number, width: number, height: number, step: number,
  roadAt: WorldSurface['roadAt'], scratch: ReturnType<typeof terrainScratch> | undefined) {
  const pitch = Math.max(16, step)
  const west = Math.floor(left / pitch) * pitch, north = Math.floor(top / pitch) * pitch
  const cols = Math.ceil(width * step / pitch) + 2, rows = Math.ceil(height * step / pitch) + 2
  const { water, elevation, moisture, temperature, heatMap, fireMap, forest, fold, roadMap } = (scratch ?? fields)(cols * rows)
  const relief = world.relief
  for (let j = 0; j < rows; j++) {
    const y = (north + j * pitch) / projection
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i, x = west + i * pitch
      const z = elevation[k] = relief.elevation(x, y)
      const wet = water[k] = step <= 64 ? world.water.wetness(x, y, z) : world.water.stillWater(x, y, z)
      if (step >= 16 && wet > 0) continue
      moisture[k] = relief.moisture(x, y, z)
      temperature[k] = relief.temperature(x, y, z)
      const heat = heatMap[k] = relief.inferno(x, y)
      fireMap[k] = world.fire(x, y, heat, wet)
      forest[k] = relief.vegetation(x, y)
      fold[k] = relief.fold(x, y)
      if (step <= 64) roadMap[k] = Math.max(-100, roadAt(x, y))
    }
  }
  let k = 0, u = 0, v = 0
  function locate(x: number, y: number) {
    const a = (x - west) / pitch, b = (y - north) / pitch
    const col = Math.floor(a), row = Math.floor(b)
    k = row * cols + col
    u = a - col
    v = b - row
  }
  function read(values: Float32Array) {
    const a = values[k] + u * (values[k + 1] - values[k])
    const b = values[k + cols] + u * (values[k + cols + 1] - values[k + cols])
    return a + v * (b - a)
  }
  function northRise(field: Float32Array) {
    return (field[k] - field[k + cols]) * (1 - u) + (field[k + 1] - field[k + cols + 1]) * u
  }
  const northSlope = () => northRise(water) / pitch
  // Measure the direction in ground space. Depth increases northward on the near bank.
  function bankScale(field: Float32Array) {
    const north = northRise(field) * projection
    const east = (field[k + 1] - field[k]) * (1 - v) + (field[k + cols + 1] - field[k + cols]) * v
    return 1 - .28 * north / Math.sqrt(1 + north * north + east * east)
  }
  return { locate, read, northSlope, bankScale, water, elevation, moisture, temperature, heatMap, fireMap, forest, fold, roadMap }
}
