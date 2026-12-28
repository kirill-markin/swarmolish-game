import { random } from '../random.ts'
import type { Level } from '../world.ts'
import { settingFor } from './level.ts'

export type Location = Pick<Level, 'seed' | 'number' | 'race' | 'biome'> & {
  name: string
  x: number
  y: number
}

const roots = {
  grassland: ['Oak', 'Willow', 'Green', 'Briar', 'Wolf', 'Gold', 'Thorn', 'Moss', 'Pine', 'Fox'],
  inferno: ['Ash', 'Grim', 'Scorch', 'Dusk', 'Black', 'Ember', 'Cinder', 'Fang', 'Doom', 'Flame'],
}
const endings = ['ford', 'vale', 'watch', 'fall', 'moor', 'rock', 'gate', 'crest', 'hold', 'reach']

export function locations(run: number, number: number): Location[] {
  const key = run ^ Math.imul(number, 0x9e3779b9) ^ Math.floor(number / 2 ** 32)
  const roll = random(key)
  // Flipping the high bit offsets each opening roll by half its range, opposing guard and gate sides.
  const fork = number <= 3 ? 0x80000000 : roll(2 ** 32) | 1
  const seeds = number === 1 ? [run] : [run, (run ^ fork) >>> 0]
  const suffix = roll(endings.length)
  return seeds.map((seed, index) => {
    const { race, biome } = settingFor(seed, number)
    const name = roots[biome][roll(roots[biome].length)] + endings[(suffix + index) % endings.length]
    const x = number === 1 ? 50 : 27 + index * 46 + roll(7) - 3
    return { seed, number, race, biome, name, x, y: 45 + roll(11) }
  })
}
