import { biomeFor, biomeId, type BiomeProfile } from '../content/biomes.ts'
import { interpolate } from '../contour.ts'
import { along, ridge, shore, survey, type Road } from './road-path.ts'
import { random } from '../random.ts'
import type { Level, Point } from '../world.ts'
import { generateLevel } from './level.ts'

export const legacyLayout = 1
export const latestLayout = 2
export type CampaignLayout = typeof legacyLayout | typeof latestLayout

export function isCampaignLayout(value: unknown): value is CampaignLayout {
  return value === legacyLayout || value === latestLayout
}

export type Location = Pick<Level, 'seed' | 'race' | 'biome'> & Point & {
  id: number
  col: number
  row: number
  name: string
  kind: 'Farmstead' | 'Village' | 'Town' | 'City' | 'Castle' | 'Stronghold' | 'Fortress'
  difficulty: number
}

export const spacing = 152
export const rowHeight = 144

// Pair signed coordinates independently of the 32-bit seed used by the battlefield.
export function identity(col: number, row: number) {
  const x = col < 0 ? -2 * col - 1 : 2 * col
  const y = row < 0 ? -2 * row - 1 : 2 * row
  return (x + y) * (x + y + 1) / 2 + y
}

export function mix(n: number) {
  n = Math.imul(n ^ n >>> 16, 0x7feb352d)
  n = Math.imul(n ^ n >>> 15, 0x846ca68b)
  return (n ^ n >>> 16) >>> 0
}

export function campaignRelief(seed: number) {
  const sample = (x: number, y: number) => mix(seed ^ Math.imul(374761393, x) ^ Math.imul(668265263, y)) / 2 ** 31 - 1
  function smooth(x: number, y: number) {
    const ease = (n: number) => {
      const base = Math.floor(n), fraction = n - base
      return base + fraction * fraction * (3 - 2 * fraction)
    }
    return interpolate(ease(x), ease(y), sample)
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

  return { height, river, sample, smooth }
}

export function gridPosition({ height, river }: Pick<ReturnType<typeof campaignRelief>, 'height' | 'river'>, col: number, row: number, seed: number) {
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

export function siteName({ roots, endings }: BiomeProfile['placeNames'], roll: ReturnType<typeof random>) {
  return roots[roll(roots.length)] + endings[roll(endings.length)]
}

export const namingRoll = (seed: number) => random(seed ^ 0xba7148)

type BattleWorld = {
  seed: number
  capital: Location
  roads: (site: Location) => Road<Pick<Location, 'id' | 'seed' | 'x' | 'y'>>[]
}

export function capitalSite(seed: number): Location {
  const { id: biome, occupant: race, placeNames } = biomeFor(biomeId.grassland)
  return { id: 0, col: 0, row: 0, x: 0, y: 0, seed, difficulty: 1,
    kind: 'Farmstead', biome, race, name: siteName(placeNames, namingRoll(seed)) }
}

export function createOpening(seed: number): BattleWorld {
  const terrain = campaignRelief(seed)
  const capital = capitalSite(seed)
  const id = identity(-1, 0), nextSeed = mix(seed ^ id)
  const village = { id, seed: nextSeed, ...gridPosition(terrain, -1, 0, nextSeed) }
  const road = survey(capital, village, terrain.height, terrain.river, 20)
  return { seed, capital, roads: () => [road] }
}

export function battleBearings(world: Pick<BattleWorld, 'roads'>, site: Location): Point[] {
  return world.roads(site).map(road => {
    const near = along(road, road.a.id === site.id ? .15 : .85)
    return { x: near.x - site.x, y: near.y - site.y }
  })
}

export function battlefield(world: Pick<BattleWorld, 'roads'>, site: Location) {
  return generateLevel(site.seed, site.difficulty, { biome: site.biome, race: site.race, bearings: battleBearings(world, site) })
}
