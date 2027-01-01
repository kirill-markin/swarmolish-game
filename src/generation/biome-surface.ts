import { grain, type Grain } from '../contour.ts'
import { projection } from '../world-core.ts'
import { campaignRelief } from './campaign-base.ts'
import { infernoHeat } from './world-relief.ts'

export const ashThreshold = .64
export const landNoise = (seed: number) => grain(seed ^ 0x85e2a5)
export const scorch = (heat: number, patch: number) => heat + patch * .36 * Math.min(1, heat * 5)

export function landPatch(x: number, py: number, broad: number, brush: number, patch: Grain, flecks: Grain, fine?: Grain) {
  return .65 * broad + .32 * patch(x / 52, py / 26) + .15 * flecks(x / 14, py / 7)
    + .06 * brush + (fine ? .012 * fine(x / 2, py / 1.25) : 0)
}

export function naturalAsh(seed: number) {
  const { smooth } = campaignRelief(seed)
  const noise = landNoise(seed)
  return (x: number, y: number) => {
    const heat = infernoHeat(smooth, x, y)
    if (!heat) return false
    const py = y * projection
    const patch = landPatch(x, py, noise(x / 133, py / 96), noise(x / 9, py / 4), noise, noise, noise)
    return scorch(heat, patch) > ashThreshold
  }
}
