import { interpolate } from '../contour.ts'
import { along, network, ridge, shore } from './roads.ts'
import { random } from '../random.ts'
import type { Level, Point } from '../world.ts'
import { generateLevel } from './level.ts'

export type Location = Pick<Level, 'seed' | 'race' | 'biome'> & Point & {
  id: number
  col: number
  row: number
  name: string
  kind: 'Farmstead' | 'Village' | 'Town' | 'City' | 'Castle' | 'Stronghold' | 'Fortress'
  difficulty: number
}

function settlementKind(difficulty: number): Location['kind'] {
  if (difficulty >= 12) return 'Fortress'
  if (difficulty >= 8) return 'Stronghold'
  if (difficulty >= 5) return 'Castle'
  if (difficulty === 4) return 'City'
  if (difficulty === 3) return 'Town'
  if (difficulty === 2) return 'Village'
  return 'Farmstead'
}

const roots = {
  grassland: ['Oak', 'Willow', 'Green', 'Briar', 'Wolf', 'Gold', 'Thorn', 'Moss', 'Pine', 'Fox', 'Silver', 'Raven', 'Elm', 'Stone'],
  inferno: ['Ash', 'Grim', 'Scorch', 'Dusk', 'Black', 'Ember', 'Cinder', 'Fang', 'Doom', 'Flame', 'Iron', 'Blood', 'Night', 'Coal'],
}
const endings = ['ford', 'vale', 'watch', 'fall', 'moor', 'rock', 'gate', 'crest', 'hold', 'reach', 'mere', 'ridge', 'spire', 'wick']

export const spacing = 152
export const rowHeight = 144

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
  function smooth(x: number, y: number) {
    const ease = (n: number) => {
      const base = Math.floor(n), fraction = n - base
      return base + fraction * fraction * (3 - 2 * fraction)
    }
    return interpolate(ease(x), ease(y), sample)
  }
  function climate(x: number, y: number) {
    const land = interpolate(x / 350, y / 340, sample) + .32 * interpolate(x / 115, y / 104, sample)
      + .10 * interpolate(x / 30, y / 30, sample)
    const influence = Math.min(1, Math.max(0, (Math.hypot(x, y) - 185) / 240))
    if (influence === 1) return land
    const border = (turn * y - 48) / 100 + .11 * Math.sin(x / 26) + .08 * interpolate(x / 16, y / 16, sample)
    return (1 - influence) * border + influence * land
  }

  function river(x: number, y: number) {
    const bend = 96 * smooth(x / 1260 + 41, y / 175 + 27)
    const bank = 28 * smooth(x / 720 - 84, y / 76 + 33)
    const channel = x + 200 + bend + bank
    const valley = Math.round(channel / 400)
    const width = 8.5 + 2.5 * smooth(valley + 70, y / 93 - 32)
    return width - Math.abs(channel - valley * 400)
  }

  function height(x: number, y: number) {
    const high = smooth(x / 149 + 135, y / 115 - 74) + .33 * smooth(x / 47, y / 39)
    return Math.min(high, .09 + Math.max(0, -river(x, y) - 4) * .029)
  }

  function forest(x: number, y: number) {
    return smooth(x / 39 + 75, y / 38) + .28 * smooth(x / 17 - 11, y / 19 + 26)
  }

  function heat(x: number, y: number, z: number, channel: number, cover: number) {
    const warmth = climate(x, y)
    if (Math.abs(warmth) > .6) return warmth
    // Let outcrops and lake rims hold the warm side, with woods and low riverbanks on the cool side.
    const rock = Math.min(1, Math.max(0, (z - .23) / .32))
    const shoreland = Math.max(0, 1 - Math.abs(z - shore - .07) / .19)
    const bank = Math.max(0, 1 - Math.abs(channel + 5) / 20)
    const woods = Math.min(1, Math.max(0, (cover - .04) * 2))
    const terrain = .43 * rock + .16 * shoreland - .32 * bank - .38 * woods * (1 - rock)
    return warmth + terrain * (1 - (warmth / .6) ** 2)
  }

  function position(col: number, row: number, seed: number) {
    if (!col && !row) return { x: 0, y: 0 }
    const roll = random(seed)
    const x = (col + (row & 1) / 2) * spacing, y = row * rowHeight
    const candidates = Array.from({ length: 8 }, () => ({ x: x + roll(53) - 26, y: y + roll(45) - 22 }))
    // At least one edge of the placement window clears the widest channel.
    candidates.push({ x: x - 42, y }, { x: x + 42, y })
    let best: Point | undefined
    let score = Infinity
    for (const point of candidates) {
      if (river(point.x, point.y) > -14) continue
      const z = height(point.x, point.y)
      if (z > shore + .12 && z < ridge - .12) return point
      if (Math.abs(z) < score) {
        score = Math.abs(z)
        best = point
      }
    }
    if (!best) throw new Error(`No dry settlement bank near ${x},${y}`)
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
    const biome = heat(x, y, height(x, y), river(x, y), forest(x, y)) > 0 ? 'inferno' : 'grassland'
    const race = biome === 'inferno' ? 'demons' : 'humans'
    const distance = Math.hypot(x, y) / spacing
    const step = steps.get(id)
    const difficulty = step ?? Math.max(4, Math.round(1.45 * distance) + 1 + roll(3))
    const name = roots[biome][roll(roots[biome].length)] + endings[roll(endings.length)]
    const kind = settlementKind(difficulty)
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
  const roads = network(at, neighbors, height, river, trail)
  return { seed, heat, height, river, forest, at, neighbors, roads, capital: trail[0], trail }
}

export type Kingdom = ReturnType<typeof createKingdom>

export function frontier(world: Kingdom, owned: ReadonlyMap<number, Location>) {
  return new Set(frontierSites(world, owned).keys())
}

export function frontierSites(world: Kingdom, owned: ReadonlyMap<number, Location>) {
  if (!owned.size) return new Map([[world.capital.id, world.capital]])
  const targets = new Map<number, Location>()
  for (const site of owned.values()) {
    for (const { a, b } of world.roads(site)) {
      const next = a.id === site.id ? b : a
      if (!owned.has(next.id)) targets.set(next.id, next)
    }
  }
  return targets
}

export function battleBearings(world: Kingdom, site: Location): Point[] {
  return world.roads(site).map(road => {
    const near = along(road, road.a.id === site.id ? .15 : .85)
    return { x: near.x - site.x, y: near.y - site.y }
  })
}

export function battlefield(world: Kingdom, site: Location) {
  return generateLevel(site.seed, site.difficulty, { biome: site.biome, race: site.race, bearings: battleBearings(world, site) })
}
