import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { pixels } from '../src/rendering/pixels.ts'

// Four 640px frames per spell, registered to the same contact points as disasterCells.
export async function disasterDetail(): Promise<OffscreenCanvas> {
  const source = sharp(fileURLToPath(new URL('../art/disaster-detail.png', import.meta.url)))
  const { width, height, hasAlpha } = await source.metadata()
  if (!hasAlpha || width !== 2560 || height !== 2560) {
    throw new RangeError('Expected a transparent 4 × 4 disaster sheet with 640px frames')
  }
  const side = 4 * 384
  const indexed = await source.resize(side, side).png({ palette: true, colours: 256, dither: 0 }).toBuffer()
  const { canvas, ctx } = pixels(side, side)
  ctx.drawImage(await loadImage(indexed) as unknown as CanvasImageSource, 0, 0)
  return canvas
}
