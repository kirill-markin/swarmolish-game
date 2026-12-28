import { interpolate } from '../contour.ts'
import { network, ridge, shore } from './roads.ts'
import { random } from '../random.ts'
import type { Level, Point } from '../world.ts'
import { generateLevel } from './level.ts'

export type Location = Pick<Level, 'seed' | 'race' | 'biome'> & Point & {
  id: number
  col: number
  row: number
  name: string
  kind: 'Farmstead' | 'Village' | 'Town' | 'Castle'
  difficulty: number
}

const kinds = ['Farmstead', 'Village', 'Town', 'Castle'] as const
const trailKinds = ['Farmstead', 'Village', 'Town', 'Village', 'Castle'] as const
const roots = {
  grassland: ['Oak', 'Willow', 'Green', 'Briar', 'Wolf', 'Gold', 'Thorn', 'Moss', 'Pine', 'Fox', 'Silver', 'Raven', 'Elm', 'Stone'],
  inferno: ['Ash', 'Grim', 'Scorch', 'Dusk', 'Black', 'Ember', 'Cinder', 'Fang', 'Doom', 'Flame', 'Iron', 'Blood', 'Night', 'Coal'],
}
const endings = ['ford', 'vale', 'watch', 'fall', 'moor', 'rock', 'gate', 'crest', 'hold', 'reach', 'mere', 'ridge', 'spire', 'wick']

export const spacing = 112
export const rowHeight = 96

// Pair signed coordinates independently of the 32-bit seed used by the battlefield.
function identity(col: number, row: number) {
  const x = col < 0 ? -2 * col - 1 : 2 * col
  const y = row < 0 ? -2 * row - 1 : 2 * row
  return (x + y) * (x + y + 1) / 2 + y
}

function mix(n: number) {
  n = Math.imul(n ^ n >>> 16, 0x7feb352d)
  n = Math.imul(n ^ n >>> 15, 0x846ca68b)
  return (n ^ n >>> 16) >>> 0
}

export function createKingdom(seed: number) {
  const sample = (x: number, y: number) => mix(seed ^ Math.imul(374761393, x) ^ Math.imul(668265263, y)) / 2 ** 31 - 1
  const turn = seed & 1 ? 1 : -1
  const path = [[0, 0], [-1, 0], [-1, turn], [0, turn * 2], [1, turn * 2]]
  const steps = new Map(path.map(([x, y], i) => [identity(x, y), i + 1]))
  function heat(x: number, y: number) {
    const land = interpolate(x / 236, y / 236, sample) + .36 * interpolate(x / 74, y / 74, sample)
      + .13 * interpolate(x / 21, y / 21, sample)
    const influence = Math.min(1, Math.max(0, (Math.hypot(x, y) - 155) / 150))
    if (influence === 1) return land
    const border = (turn * y - 48) / 100 + .11 * Math.sin(x / 26) + .08 * interpolate(x / 16, y / 16, sample)
    return (1 - influence) * border + influence * land
  }

  function height(x: number, y: number) {
    return interpolate(x / 105 + 135, y / 89 - 74, sample) + .32 * interpolate(x / 36, y / 31, sample)
  }

  function position(col: number, row: number, seed: number) {
    if (!col && !row) return { x: 0, y: 0 }
    const roll = random(seed)
    const candidate = () => ({
      x: (col + (row & 1) / 2) * spacing + roll(37) - 18,
      y: row * rowHeight + roll(33) - 16,
    })
    let best = candidate()
    for (let i = 0; i < 5; i++) {
      const z = height(best.x, best.y)
      if (z > shore + .16 && z < ridge - .16) break
      const next = candidate()
      if (Math.abs(height(next.x, next.y)) < Math.abs(z)) best = next
    }
    return best
  }

  const sites = new Map<number, Location>()
  function at(col: number, row: number): Location {
    const id = identity(col, row)
    const cached = sites.get(id)
    if (cached) return cached
    const battleSeed = id === 0 ? seed : mix(seed ^ id)
    const roll = random(battleSeed ^ 0xba7148)
    const { x, y } = position(col, row, battleSeed)
    const biome = heat(x, y) > 0 ? 'inferno' : 'grassland'
    const race = biome === 'inferno' ? 'demons' : 'humans'
    const distance = Math.hypot(x, y) / spacing
    const step = steps.get(id)
    const difficulty = step ?? Math.max(4, Math.round(1.45 * distance) + 1 + roll(3))
    const name = roots[biome][roll(roots[biome].length)] + endings[roll(endings.length)]
    const kind = step ? trailKinds[step - 1] : kinds[roll(kinds.length)]
    const site = { id, col, row, x, y, seed: battleSeed, name, race, biome, difficulty, kind } satisfies Location
    if (sites.size >= 4096) sites.delete(sites.keys().next().value!)
    sites.set(id, site)
    return site
  }

  // Clockwise from east. Adjacent triples also define the shared corners of each territory.
  function neighbors({ col, row }: Location) {
    const east = col + (row & 1)
    return [
      at(col + 1, row), at(east, row + 1), at(east - 1, row + 1),
      at(col - 1, row), at(east - 1, row - 1), at(east, row - 1),
    ]
  }

  const trail = path.map(([col, row]) => at(col, row))
  const roads = network(at, neighbors, height, trail)
  return { seed, heat, height, at, neighbors, roads, capital: trail[0], trail }
}

export type Kingdom = ReturnType<typeof createKingdom>

export function frontier(world: Kingdom, owned: ReadonlyMap<number, Location>) {
  const targets = new Set<number>()
  for (const site of owned.values()) {
    for (const { a, b } of world.roads(site)) {
      const next = a.id === site.id ? b : a
      if (!owned.has(next.id)) targets.add(next.id)
    }
  }
  return targets
}

export function battlefield(site: Location) {
  return generateLevel(site.seed, site.difficulty, { biome: site.biome, race: site.race })
}
