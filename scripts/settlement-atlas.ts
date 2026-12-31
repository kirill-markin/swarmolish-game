import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { pixels } from '../src/rendering/pixels.ts'
import { projectSettlements } from './settlement-projection.ts'

// Ten 140 × 130 markers per faction, with transparent gutters for scaled maps.
export async function settlementAtlas(): Promise<OffscreenCanvas> {
  const width = 1400, height = 260
  const source = sharp(fileURLToPath(new URL('../art/settlements.png', import.meta.url)))
  const meta = await source.metadata()
  if (meta.width !== width * 3 || meta.height !== height * 3 || !meta.hasAlpha) {
    throw new RangeError('Expected 10 × 2 transparent settlement cells of 420 × 390 pixels')
  }
  const data = projectSettlements(await source.ensureAlpha().raw().toBuffer())
  const indexed = await sharp(data, { raw: { width: meta.width, height: meta.height, channels: 4 } })
    .resize(width, height).png({ palette: true, colours: 256, dither: 0 }).toBuffer()
  const sheet = pixels(width, height)
  sheet.ctx.drawImage(await loadImage(indexed) as unknown as CanvasImageSource, 0, 0)
  return sheet.canvas
}
