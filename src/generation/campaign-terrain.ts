import { climateBands } from '../content/biomes.ts'
import { interpolate } from '../contour.ts'
import type { random } from '../random.ts'
import type { Point } from '../world.ts'
import { campaignRelief, identity, siteName, type Location } from './campaign-base.ts'
import { shore } from './road-path.ts'

export function campaignTerrain(seed: number) {
  const bands = climateBands()
  const { height, river, sample, smooth } = campaignRelief(seed)
  const turn = seed & 1 ? 1 : -1
  function climate(x: number, y: number) {
    const land = interpolate(x / 350, y / 340, sample) + .32 * interpolate(x / 115, y / 104, sample)
      + .10 * interpolate(x / 30, y / 30, sample)
    const influence = Math.min(1, Math.max(0, (Math.hypot(x, y) - 185) / 240))
    if (influence === 1) return land
    const border = (turn * y - 48) / 100 + .11 * Math.sin(x / 26) + .08 * interpolate(x / 16, y / 16, sample)
    return (1 - influence) * border + influence * land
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

  function biomeAtHeat(warmth: number) {
    for (let i = bands.length - 1; i > 0; i--) {
      if (warmth > bands[i].heatAbove) return bands[i]
    }
    return bands[0]
  }

  return { seed, bands, biomeAtHeat, heat, height, river, forest }
}

export type CampaignTerrain = ReturnType<typeof campaignTerrain>

export function describeSite({ biomeAtHeat, heat, height, river, forest }: CampaignTerrain,
  col: number, row: number, { x, y }: Point, seed: number, difficulty: number, kind: Location['kind'],
  roll: ReturnType<typeof random>): Location {
  const { id: biome, occupant: race, placeNames } =
    biomeAtHeat(heat(x, y, height(x, y), river(x, y), forest(x, y)))
  const name = siteName(placeNames, roll)
  return { id: identity(col, row), col, row, x, y, seed, name, race, biome, difficulty, kind }
}
