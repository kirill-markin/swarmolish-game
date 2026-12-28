import { baseDamage, guard } from '../content/creatures.ts'
import type { random } from '../random.ts'
import { openingHealth } from './opening-level.ts'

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

// Budget health and damage in basic hits so rounding and random spreads preserve hit counts.
const opening = {
  count: 1, bombardCount: 0, supportCount: 0, watchCount: 0, hospitalCount: 0, houseCount: 0,
  wallHp: 0, moat: 0, size: 0, variation: 0, health: openingHealth,
  guardCount: 0, guardVariation: 0, guardHp: guard.body.maxHp / baseDamage,
  damage: guard.attacks[0].damage / baseDamage, strikeRadius: guard.attacks[0].areaRadius,
}
type Settings = Record<keyof typeof opening, number>
type Dimension = {
  id: keyof Settings
  category: 'layout' | 'objectives' | 'defense'
  from: number
  compatible: (settings: Readonly<Settings>) => boolean
  values: readonly number[] | { min: number, max: number, spread?: number }
  probability: Curve // level to chance
  intensity: Curve // target difficulty to value
  cost: Curve // value to difficulty points, strictly increasing
}

const guarded = (s: Settings) => s.guardCount > 0
const dimensions: Dimension[] = [
  {
    id: 'count', category: 'objectives', from: 4, compatible: () => true,
    values: [1, 2, 3, 4],
    probability: [[2, 1]],
    intensity: [[0, 1], [60, 4]],
    cost: [[1, 0], [4, 15]],
  },
  {
    id: 'guardCount', category: 'defense', from: 2, compatible: () => true,
    values: [0, 1, 2, 3, 4, 5, 6, 7],
    probability: [[2, 1], [3, 1], [4, 0], [5, 1]],
    intensity: [[0, 0], [10, 1], [20, 1], [40, 5], [50, 6], [70, 7]],
    cost: [[0, 0], [7, 21]],
  },
  {
    id: 'size', category: 'layout', from: 2, compatible: s => s.count > 1,
    values: { min: 0, max: 200 },
    probability: [[2, 0.4], [20, 0.9]],
    intensity: [[0, 0], [80, 200]],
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
    id: 'guardVariation', category: 'layout', from: 2, compatible: guarded,
    values: { min: 0, max: 1 },
    probability: [[2, 1]],
    intensity: [[10, 0.6], [40, 1]],
    cost: [[0, 0], [1, 1]],
  },
  {
    id: 'guardHp', category: 'defense', from: 2, compatible: guarded,
    values: { min: opening.guardHp, max: 360, spread: 10 },
    probability: [[2, 1]],
    intensity: [[0, opening.guardHp], [80, 360]],
    cost: [[opening.guardHp, 0], [360, 4]],
  },
  {
    id: 'damage', category: 'defense', from: 2, compatible: guarded,
    values: { min: opening.damage, max: 30 },
    probability: [[2, 1]],
    intensity: [[10, opening.damage], [80, 30]],
    cost: [[opening.damage, 0], [30, 2]],
  },
  {
    id: 'strikeRadius', category: 'defense', from: 2, compatible: guarded,
    values: { min: opening.strikeRadius, max: 32 },
    probability: [[2, 1]],
    intensity: [[10, opening.strikeRadius], [80, 32]],
    cost: [[opening.strikeRadius, 0], [32, 2]],
  },
  {
    id: 'wallHp', category: 'defense', from: 3, compatible: guarded,
    values: { min: 0, max: 96, spread: 8 },
    probability: [[3, 1], [5, 1], [6, 0], [7, 1], [8, 0], [9, 0], [10, 1], [11, 0.6], [15, 0.9]],
    intensity: [[0, 32], [20, 40], [80, 96]],
    cost: [[0, 0], [96, 4]],
  },
  {
    id: 'bombardCount', category: 'defense', from: 4, compatible: s => s.count >= 2,
    values: [0, 1, 2],
    probability: [[4, 1], [5, 1], [6, 0], [8, 0], [9, 1]],
    intensity: [[20, 0], [30, 1], [60, 2]],
    cost: [[0, 0], [2, 5]],
  },
  {
    id: 'moat', category: 'defense', from: 7, compatible: s => s.wallHp > 0,
    values: [0, 1],
    probability: [[7, 1], [10, 1], [11, 0.55], [25, 0.8]],
    intensity: [[0, 1]],
    cost: [[0, 0], [1, 0.5]],
  },
  {
    id: 'supportCount', category: 'defense', from: 8, compatible: guarded,
    values: [0, 1, 2],
    probability: [[8, 1], [10, 1], [11, 0.55], [25, 0.9]],
    intensity: [[0, 1], [42.5, 1], [50, 2]],
    cost: [[0, 0], [2, 1.5]],
  },
  {
    id: 'watchCount', category: 'defense', from: 3, compatible: () => true,
    values: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    probability: [[3, 1]],
    intensity: [[0, 0], [15, 1], [30, 2], [40, 3], [60, 5], [80, 8]],
    cost: [[0, 0], [8, 4]],
  },
  {
    id: 'hospitalCount', category: 'defense', from: 7, compatible: guarded,
    values: [0, 1],
    probability: [[7, 1], [8, 0], [9, 0], [10, 0.5], [25, 0.9]],
    intensity: [[0, 1]],
    cost: [[0, 0], [1, 0.5]],
  },
  {
    id: 'houseCount', category: 'objectives', from: 2, compatible: () => true,
    values: [0, 1, 2, 3, 4],
    probability: [[2, 1]],
    intensity: [[0, 1], [25, 2], [50, 3], [80, 4]],
    cost: [[0, 0], [4, 1]],
  },
  {
    id: 'health', category: 'objectives', from: 2, compatible: () => true,
    values: { min: opening.health, max: 3000, spread: 120 },
    probability: [[2, 1]],
    intensity: [[0, opening.health], [50, 2550], [70, 2700], [80, 3000]],
    cost: [[opening.health, 0], [3000, 14]],
  },
]

export function resolveSettings(number: number, roll: ReturnType<typeof random>): Settings {
  const wave = Math.floor((number - 1) / 5)
  const peak = interpolate([[0, 40], [4, 80]], wave)
  const trough = interpolate([[0, 0], [1, 20], [4, 30]], wave)
  const phase = ((number - 1) % 5) / 4
  const target = trough + phase * (peak - trough)
  const settings: Settings = { ...opening }
  let remaining = target
  for (const d of dimensions) {
    if (number < d.from || !d.compatible(settings)) continue
    if (roll(10000) >= 10000 * interpolate(d.probability, number)) continue
    const affordable = interpolate(d.cost.map(([value, cost]) => [cost, value]), remaining)
    const limit = Math.min(affordable, interpolate(d.intensity, target))
    const value = 'max' in d.values
      ? Math.min(limit, d.values.max, Math.max(d.values.min, Math.min(d.values.max, limit) - (d.values.spread ? roll(d.values.spread) : 0)))
      : d.values.findLast(v => v <= limit)
    if (value === undefined || ('min' in d.values && value < d.values.min)) {
      throw new RangeError(`No allowed ${d.id} value within level ${number} limit ${limit}`)
    }
    settings[d.id] = value
    remaining -= interpolate(d.cost, value)
  }
  return settings
}
