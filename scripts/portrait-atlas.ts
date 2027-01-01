import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import type { Race } from '../src/content/races.ts'
import { unitCatalogs } from '../src/content/units.ts'
import { figureColumn, portraitSize } from '../src/rendering/portrait-size.ts'

// Both portrait tiers use catalog order at runtime, regardless of source column order.
export async function portraitAtlas(race: Race, tier: 'faces' | 'portraits' = 'portraits') {
  const { order } = unitCatalogs[race]
  const size = tier === 'faces' ? portraitSize : 320
  const width = order.length * size
  const path = fileURLToPath(new URL(`../art/${race}-${tier}.png`, import.meta.url))
  const image = await loadImage(path)
  if (image.width !== width || image.height !== size) throw new RangeError(`Expected ${width}×${size} for ${path}`)
  const sheet = new OffscreenCanvas(width, size)
  const ctx = sheet.getContext('2d')!
  for (const [i, { art }] of order.entries()) {
    ctx.drawImage(image as unknown as CanvasImageSource, figureColumn[art] * size, 0, size, size, i * size, 0, size, size)
  }
  return sheet
}
