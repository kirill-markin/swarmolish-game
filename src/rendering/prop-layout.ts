import type { StagingView } from './frame.ts'
import type { Prop, PropBlock } from '../generation/neighborhood.ts'
import { projection } from '../world.ts'
import { atlasWidth, damageY } from './sheet.ts'
import { closeScale } from './unit-sheet.ts'

// The unused right end of the damage strip fits seven inspection-density frames.
export const propWidth = 32, propHeight = 36, propTop = 28
export const propKinds = ['lamp', 'sign', 'well', 'stall', 'fence', 'cart', 'yard'] as const
export const propX = atlasWidth - propKinds.length * propWidth * closeScale

export function sceneryScale(u: number, v: number) {
  return u >= propX && u < atlasWidth && v === damageY ? closeScale : 1
}

export function propFrame({ x, y, kind }: Prop) {
  const feet = Math.round(y * projection)
  const u = propX + propKinds.indexOf(kind) * propWidth * closeScale
  return { x: x - propWidth / 2, y: feet - propTop, u, v: damageY, feet }
}

export function visibleProps(blocks: readonly PropBlock[], { cx, cy, w, h, uncropped }: StagingView) {
  const frames = []
  for (const block of blocks) {
    if (!uncropped && (cx + block.left >= w + propWidth / 2 || cx + block.right <= -propWidth / 2
      || cy + block.top >= h + propTop || cy + block.bottom <= propTop - propHeight)) continue
    for (const prop of block.props) frames.push(propFrame(prop))
  }
  return frames
}
