import type { WorldSurface } from '../generation/world-network.ts'
import { projection } from '../world.ts'

// The atlas and battle share the same world-aligned lattice. Climate and
// drainage change slowly compared with the blades of grass and water ripples.
export function sampleTerrain(world: WorldSurface, left: number, top: number, width: number, height: number, step: number,
  roadAt: WorldSurface['roadAt']) {
  const pitch = Math.max(16, step)
  const west = Math.floor(left / pitch) * pitch, north = Math.floor(top / pitch) * pitch
  const cols = Math.ceil(width * step / pitch) + 2, rows = Math.ceil(height * step / pitch) + 2
  const field = () => new Float32Array(cols * rows)
  const water = field(), elevation = field(), moisture = field(), temperature = field()
  const heatMap = field(), fireMap = field(), forest = field(), fold = field(), roadMap = field()
  const relief = world.relief
  for (let j = 0; j < rows; j++) {
    const y = (north + j * pitch) / projection
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i, x = west + i * pitch
      const z = elevation[k] = relief.elevation(x, y)
      const wet = water[k] = step <= 64 ? world.water.wetness(x, y, z) : world.water.stillWater(x, y, z)
      if (step > 16 && wet > 0) continue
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
  function northSlope() {
    return ((water[k] - water[k + cols]) * (1 - u) + (water[k + 1] - water[k + cols + 1]) * u) / pitch
  }
  return { locate, read, northSlope, water, elevation, moisture, temperature, heatMap, fireMap, forest, fold, roadMap }
}
