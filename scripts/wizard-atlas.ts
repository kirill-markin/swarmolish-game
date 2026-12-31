import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { wizardFrame, wizardSourceView } from '../src/rendering/wizard-frame.ts'
import { paintUnitShadows } from './unit-shadows.ts'

export async function wizardAtlas(scale: number): Promise<OffscreenCanvas> {
  const { columns, rows, width, height, shadowRows } = wizardFrame
  const originals = columns / 2 + 1
  const w = width * scale, h = height * scale
  const source = sharp(fileURLToPath(new URL('../art/wizard.png', import.meta.url)))
  const meta = await source.metadata()
  if (meta.width !== width * originals * closeScale || meta.height !== height * rows * closeScale || !meta.hasAlpha) {
    throw new RangeError(`Expected ${originals} × ${rows} transparent wizard poses at ${closeScale}×`)
  }
  const sheet = pixels(w * originals, h * rows)
  const data = await source.resize(sheet.canvas.width, sheet.canvas.height).ensureAlpha().raw().toBuffer()
  const image = sheet.ctx.createImageData(sheet.canvas.width, sheet.canvas.height)
  if (scale === closeScale) image.data.set(data)
  else {
    for (let a = 3; a < data.length; a += 4) data[a] = data[a] < 100 ? 0 : 255
    const indexed = await sharp(data, { raw: { width: sheet.canvas.width, height: sheet.canvas.height, channels: 4 } })
      .png({ palette: true, colours: 96, dither: 0 }).toBuffer()
    image.data.set(await sharp(indexed).ensureAlpha().raw().toBuffer())
  }
  sheet.ctx.putImageData(image, 0, 0)
  const page = pixels(w * columns, (h + shadowRows * scale) * rows)
  // Originals run from north through east to south. Mirror before baking shadows.
  for (let view = 0; view < columns; view++) {
    const facing = wizardSourceView(view)
    const column = (facing + columns / 4) % columns
    const flip = facing !== view
    page.ctx.setTransform(flip ? -1 : 1, 0, 0, 1, (view + Number(flip)) * w, 0)
    page.ctx.drawImage(sheet.canvas, column * w, 0, w, h * rows, 0, 0, w, h * rows)
  }
  page.ctx.resetTransform()
  paintUnitShadows(page.canvas, 'humans', 'wizard', scale)
  return page.canvas
}
