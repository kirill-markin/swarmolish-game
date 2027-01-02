import { ground } from './content/ground.ts'

export const terrainSize = 112
export const terrainSurfaces = [
  ground.grass, ground.ash, ground.high, ground.slope, ground.cliff,
  ground.ravine, ground.water, ground.lava, ground.mountain, 'road',
] as const
