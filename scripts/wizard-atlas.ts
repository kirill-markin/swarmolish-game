import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { shadowInk } from '../src/rendering/lighting.ts'
import { projection } from '../src/world-core.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { wizardFall, wizardFrame, wizardSourceView } from '../src/rendering/wizard-frame.ts'
import { paintUnitShadows } from './unit-shadows.ts'
import { bakeCasts } from './wizard-cast.ts'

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
  bakeCasts(sheet.canvas, scale)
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
  paintUnitShadows(page.canvas, 'humans', 'wizard', scale, Array.from({ length: wizardFrame.rows }, (_, i) => i))
  return page.canvas
}

// Keep the dropping knees and trailing boots registered to the same patch of ground.
export async function wizardFallAtlas(): Promise<OffscreenCanvas> {
  const source = sharp(fileURLToPath(new URL('../art/wizard-fall.png', import.meta.url)))
  const { width, height } = await source.metadata()
  if (width !== 1254 || height !== 1254) throw new RangeError('Expected two columns of three wizard fall poses')
  const anchors = [[350, 414], [906, 411], [280, 373], [839, 375], [235, 305], [786, 300]]
  const { scale } = wizardFall
  const w = wizardFall.width * scale, h = wizardFrame.height * scale
  const page = pixels(w * wizardFall.frames, h)
  for (const [i, [x, feet]] of anchors.entries()) {
    const left = i % 2 * 627, top = Math.floor(i / 2) * 418
    const { data, info } = await source.clone().extract({ left, top, width: 627, height: 418 })
      .resize(376).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const cell = pixels(info.width, info.height)
    const image = cell.ctx.createImageData(info.width, info.height)
    for (let a = 3; a < data.length; a += 4) data[a] = data[a] < 100 ? 0 : 255
    image.data.set(data)
    const origin = i * w + wizardFall.left * scale
    cell.ctx.putImageData(image, 0, 0)
    const dx = origin - Math.round((x - left) * .6), anchor = Math.round(feet * .6)
    const ground = wizardFrame.feet * scale
    const mask = pixels(w, h)
    mask.ctx.translate(wizardFall.left * scale, ground)
    // The projected height collapses as the wizard lands. Keep the final silhouette under his cloak.
    const lift = [1, .84, .64, .4, .18, 0][i]
    mask.ctx.transform(1, 0, -.32 * lift, .26 - .42 * lift, 2 * scale, scale)
    mask.ctx.drawImage(cell.canvas, dx - origin, -anchor)
    mask.ctx.resetTransform()
    mask.ctx.globalCompositeOperation = 'source-in'
    mask.ctx.fillStyle = shadowInk + '85'
    mask.ctx.fillRect(0, 0, w, h)
    page.ctx.drawImage(mask.canvas, i * w, 0)
    page.ctx.drawImage(cell.canvas, dx, ground - anchor)
  }
  return page.canvas
}
