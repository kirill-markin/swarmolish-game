import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { pixels } from '../src/rendering/pixels.ts'

// Four large impact scenes above a 4 × 4 grid of independent animation parts.
export async function disasterAtlas(): Promise<OffscreenCanvas> {
  const source = sharp(fileURLToPath(new URL('../art/disasters.png', import.meta.url)))
  const meta = await source.metadata()
  if (!meta.hasAlpha || meta.width !== 1280 || meta.height !== 2560) {
    throw new RangeError('Expected a transparent 1280 × 2560 disaster sheet')
  }
  const width = 768, height = width * 2
  const indexed = await source.resize(width, height).png({ palette: true, colours: 256, dither: 0 }).toBuffer()
  const { canvas, ctx } = pixels(width, height)
  const image = ctx.createImageData(width, height)
  image.data.set(await sharp(indexed).ensureAlpha().raw().toBuffer())
  ctx.putImageData(image, 0, 0)
  return canvas
}
