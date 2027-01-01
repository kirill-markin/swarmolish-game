import { sigilSize, sigilX } from './magic-tiles.ts'

// Just before the map switches to battle, the largest cast is 91 pixels
// across and the trained Time Stop ring spans 152 pixels.
export const overviewFields = ['shockWave', 'protectiveDome', 'earthquake', 'healing', 'resurrection', 'arrowStorm'] as const
export const overviewFieldSize = sigilSize * 2
export const overviewRingSize = sigilSize * 4
export const overviewRings = ['fire', 'grace', 'ice', 'void', 'warn'] as const

const crops = new Map<number, { x: number, y: number, size: number }>()
overviewRings.forEach((kind, i) => crops.set(sigilX[kind], { x: i * overviewRingSize, y: 0, size: overviewRingSize }))
overviewFields.forEach((kind, i) => crops.set(sigilX[kind], { x: i * overviewFieldSize, y: overviewRingSize, size: overviewFieldSize }))

export function overviewCrop(u: number, pixels: number) {
  return pixels > sigilSize ? crops.get(u) : undefined
}
