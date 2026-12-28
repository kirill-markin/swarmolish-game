import { interpolate } from '../contour.ts'
import type { Level, Point } from '../world.ts'

export function woodland({ width, height, seed }: Pick<Level, 'width' | 'height' | 'seed'>) {
  function sample(x: number, y: number) {
    let n = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
    n = Math.imul(n ^ n >>> 13, 1274126177)
    return ((n ^ n >>> 16) >>> 0) / 2 ** 31 - 1
  }
  return ({ x, y }: Point) => {
    const depth = Math.min(width / 2 - Math.abs(x), height / 2 - Math.abs(y))
    const groves = .85 * interpolate(x / 113, y / 106, sample)
      + .48 * interpolate(x / 45 + 53, y / 48 - 19, sample)
      + .25 * interpolate(x / 19 - 37, y / 21 + 61, sample)
    const edge = Math.max(0, .58 - depth / 104)
    return groves + edge > .63 && sample(Math.round(x), Math.round(y)) > -.78
  }
}
