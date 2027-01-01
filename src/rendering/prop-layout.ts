import type { StagingView } from './frame.ts'
import type { Prop, PropBlock } from '../generation/neighborhood.ts'
import type { Race } from '../content/races.ts'
import { projection } from '../world.ts'
import { atlasWidth, damageY } from './sheet.ts'

export const propWidth = 32, propHeight = 36, propTop = 28
export const streetProps = ['lamp', 'sign', 'well', 'stall', 'fence', 'cart', 'yard'] as const
export const propKinds = [...streetProps, 'crate', 'bench', 'planter'] as const
const propX = atlasWidth - propKinds.length * propWidth

// Measured from the painted ground anchor. Skip raised cloth, shafts and rails.
export function propSupport(kind: Prop['kind'], race: Race, x: number, y: number) {
  switch (kind) {
    case 'bench': return x <= -4 && y >= 2 || x >= 4 && y >= -4.5
    case 'planter': return x <= -3 && y >= 2.5 || x >= 6 && y >= -2.5
    case 'stall':
      if (race === 'demons') return y >= 0
      return y >= 1 && (x < -7.5 || x > 7 || y >= 5.25)
    case 'cart':
      return x > 0 && y >= 4
    case 'fence':
      if (race === 'demons') return Math.abs(x) >= 5 && y + x / 2 >= 0
      return Math.abs(x - Math.round(x / 7) * 7) <= 2.25 && y + x / 2 >= 0
    case 'yard':
      return race === 'demons' ? y >= 1.25 : y >= -1
    default:
      return y >= -1
  }
}

export function propFrame({ x, y, kind, variant }: Prop) {
  const feet = y * projection
  const u = propX + propKinds.indexOf(kind) * propWidth
  return { x: Math.round(x) - propWidth / 2, y: Math.round(feet) - propTop, u, v: damageY + (variant ?? 0) * propHeight, feet }
}

export function visibleProps(blocks: readonly PropBlock[], { cx, cy, w, h, uncropped }: StagingView,
  profile: (prop: Prop) => number) {
  const frames = []
  for (const block of blocks) {
    if (!uncropped && (cx + block.left >= w + propWidth / 2 || cx + block.right <= -propWidth / 2
      || cy + block.top >= h + propTop || cy + block.bottom <= propTop - propHeight)) continue
    for (const prop of block.props) frames.push({ ...propFrame(prop), profile: profile(prop) })
  }
  return frames
}
