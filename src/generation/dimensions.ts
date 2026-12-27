import type { random } from '../random.ts'

type Curve = readonly (readonly [number, number])[]

function interpolate(points: Curve, x: number): number {
  if (x <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [end, b] = points[i]
    if (x <= end) {
      const [start, a] = points[i - 1]
      return a + (b - a) * (x - start) / (end - start)
    }
  }
  return points.at(-1)![1]
}

const opening = { count: 1, size: 0, variation: 0, health: 12 }
type Settings = typeof opening
type Dimension = {
  id: keyof Settings
  category: 'layout' | 'objectives'
  from: number
  compatible: (settings: Readonly<Settings>) => boolean
  values: readonly number[] | { min: number, max: number }
  probability: Curve // level to chance
  intensity: Curve // target difficulty to value
  cost: Curve // value to difficulty points, strictly increasing
}

function dimensions(maxKeeps: number): Dimension[] {
  return [
    {
      id: 'count', category: 'objectives', from: 2, compatible: () => true,
      values: [1, 2, 3, 4].slice(0, maxKeeps),
      probability: [[2, 1]],
      intensity: [[0, 1], [12, 2], [36, 3], [68, 4]],
      cost: [[1, 0], [4, 9]],
    },
    {
      id: 'size', category: 'layout', from: 2, compatible: s => s.count > 1,
      values: { min: 0, max: 200 },
      probability: [[2, 0.4], [20, 0.9]],
      intensity: [[0, 0], [56, 90], [180, 200]],
      cost: [[0, 0], [200, 3]],
    },
    {
      id: 'variation', category: 'layout', from: 2, compatible: s => s.count > 1,
      values: { min: 0, max: 1 },
      probability: [[2, 0.8], [5, 1]],
      intensity: [[0, 0.3], [80, 1]],
      cost: [[0, 0], [1, 2]],
    },
    {
      id: 'health', category: 'objectives', from: 2, compatible: () => true,
      values: { min: opening.health, max: 180 },
      probability: [[2, 1]],
      intensity: [[0, 12], [56, 58], [180, 180]],
      cost: [[12, 0], [180, 168]],
    },
  ]
}

export function resolveSettings(number: number, roll: ReturnType<typeof random>): Settings {
  const wave = Math.floor((number - 1) / 5)
  const peak = interpolate([[0, 56], [4, 96], [20, 180]], wave)
  const phase = ((number - 1) % 5) / 4
  const target = peak * (wave === 0 ? phase : 0.3 + phase * 0.7)
  const maxKeeps = number < 5 ? 2 : number < 10 ? 3 : 4
  const settings = { ...opening }
  let remaining = target
  for (const d of dimensions(maxKeeps)) {
    if (number < d.from || !d.compatible(settings)) continue
    if (roll(10000) >= 10000 * interpolate(d.probability, number)) continue
    const affordable = interpolate(d.cost.map(([value, cost]) => [cost, value]), remaining)
    const limit = Math.min(affordable, interpolate(d.intensity, target))
    const value = 'max' in d.values ? Math.min(d.values.max, limit) : d.values.findLast(v => v <= limit)
    if (value === undefined || ('min' in d.values && value < d.values.min)) {
      throw new RangeError(`No allowed ${d.id} value within level ${number} limit ${limit}`)
    }
    settings[d.id] = value
    remaining -= interpolate(d.cost, value)
  }
  return settings
}
