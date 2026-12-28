import { interpolate } from '../contour.ts'
import { random } from '../random.ts'
import type { Level, Point } from '../world.ts'
import { generateLevel } from './level.ts'

export type Location = Pick<Level, 'seed' | 'race' | 'biome'> & Point & {
  id: number
  col: number
  row: number
  name: string
  difficulty: number
}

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
  function heat(x: number, y: number) {
    const land = interpolate(x / 236, y / 236, sample) + .36 * interpolate(x / 74, y / 74, sample)
      + .13 * interpolate(x / 21, y / 21, sample)
    // Keep the capital and the two teaching outposts on opposite sides of a volcanic border.
    const influence = Math.min(1, Math.max(0, (Math.hypot(x, y) - 145) / 130))
    const border = (x - 51) / 125 + .18 * Math.sin(y / 26) + .08 * interpolate(x / 16, y / 16, sample)
    return (1 - influence) * border + influence * land
  }

  function at(col: number, row: number): Location {
    const id = identity(col, row)
    const battleSeed = id === 0 ? seed : mix(seed ^ id)
    const roll = random(battleSeed)
    const x = id === 0 ? 0 : (col + (row & 1) / 2) * spacing + roll(33) - 16
    const y = id === 0 ? 0 : row * rowHeight + roll(29) - 14
    const biome = heat(x, y) > 0 ? 'inferno' : 'grassland'
    const race = biome === 'inferno' ? 'demons' : 'humans'
    const distance = Math.hypot(x, y) / spacing
    const difficulty = id === 0 ? 1 : row === 0 && Math.abs(col) === 1 ? (col < 0 ? 2 : 3)
      : Math.max(3, Math.round(1.7 * distance) + 1 + roll(3))
    const name = roots[biome][roll(roots[biome].length)] + endings[roll(endings.length)]
    return { id, col, row, x, y, seed: battleSeed, name, race, biome, difficulty }
  }

  // Clockwise from east. Adjacent triples also define the shared corners of each territory.
  function neighbors({ col, row }: Location) {
    const east = col + (row & 1)
    return [
      at(col + 1, row), at(east, row + 1), at(east - 1, row + 1),
      at(col - 1, row), at(east - 1, row - 1), at(east, row - 1),
    ]
  }

  const capital = at(0, 0)
  const outposts = [at(-1, 0), at(1, 0)]
  return { seed, heat, at, neighbors, capital, outposts }
}

export type Kingdom = ReturnType<typeof createKingdom>

// Every settlement keeps a road one step closer to the center. Extra roads form loops.
function inward(from: Location, to: Location) {
  const dx = Math.abs(from.col) >= Math.abs(from.row) ? Math.sign(from.col) : 0
  return to.col === from.col - dx && to.row === from.row - (dx ? 0 : Math.sign(from.row))
}

export function connected(a: Location, b: Location) {
  return !a.id || !b.id || inward(a, b) || inward(b, a) || mix(a.seed ^ b.seed) % 3 !== 0
}

export function frontier(world: Kingdom, owned: ReadonlyMap<number, Location>) {
  const required = world.outposts.filter(site => !owned.has(site.id))
  const targets = new Set<number>()
  if (required.length) {
    for (const site of required) targets.add(site.id)
  } else {
    for (const site of owned.values()) {
      for (const neighbor of world.neighbors(site)) {
        if (!owned.has(neighbor.id) && connected(site, neighbor)) targets.add(neighbor.id)
      }
    }
  }
  return { targets, required }
}

export function battlefield(site: Location) {
  return generateLevel(site.seed, site.difficulty, { biome: site.biome, race: site.race })
}
