import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import type { UnitCatalog, UnitArt } from '../src/content/units.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { figureColumn } from '../src/rendering/portrait-size.ts'
import { poseHeight, unitFrame, unitFrames, unitPageWidth, unitPageHeight, unitViews } from '../src/rendering/unit-sheet.ts'

const cell = 160
const columns = 24
const baseline = 128
const referenceHeight = 104

// Columns in the authored strips. Only the horizontal component is reflected.
const east = { ready: 14, stride: 10, opposite: 15, windup: 22, contact: 11 }
const southeast = { ready: 0, stride: 3, opposite: 16, windup: 18, contact: 2 }
const south = { ready: 6, stride: 12, opposite: 12, windup: 20, contact: 7 }
const north = { ready: 8, stride: 13, opposite: 13, windup: 21, contact: 9 }
const northeast = { ready: 4, stride: 1, opposite: 17, windup: 19, contact: 5 }
const views = [east, southeast, south, southeast, east, northeast, north, northeast]

// Key drawing, lift, compression and weight shift. The last two pairs
// are the idle nod and stretch, with the feet planted in both gestures.
const sequence = [
  ['ready', 0, 0, 0], ['stride', 1, 0, 0], ['ready', 0, 1, 0], ['opposite', 1, 0, 0],
  ['ready', 0, 1, -1], ['windup', 0, 0, 0], ['contact', 0, 0, 0], ['contact', 0, 1, 0],
  ['ready', 0, 1, 1], ['ready', 0, 2, 2], ['ready', 0, -1, 0], ['ready', 0, -2, -1],
  ['fallen', 0, 0, 0],
] as const

async function strip(sheet: sharp.Sharp, row: number, size: number) {
  const width = columns * size
  const small = size < 96
  const rowImage = sheet.clone().extract({ left: 0, top: row * cell, width: columns * cell, height: cell })
    .resize(width, size, { fit: 'fill', kernel: small ? 'lanczos3' : 'nearest' })
  const data = await rowImage.ensureAlpha().raw().toBuffer()
  // Keep the outline opaque on both biomes, including the smallest sprites.
  for (let a = 3; a < data.length; a += 4) {
    if (data[a] < 100) data[a] = 0
    else {
      if (data[a] < 215) {
        data[a - 3] = 49
        data[a - 2] = 27
        data[a - 1] = 48
      }
      data[a] = 255
    }
  }
  const { ctx, canvas } = pixels(width, size)
  const image = ctx.createImageData(width, size)
  if (!small) image.data.set(data)
  else {
    const indexed = await sharp(data, { raw: { width, height: size, channels: 4 } })
      .png({ palette: true, colours: 48, dither: 0 }).toBuffer()
    image.data.set(await sharp(indexed).ensureAlpha().raw().toBuffer())
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

function paint(ctx: OffscreenCanvasRenderingContext2D, art: UnitArt, source: OffscreenCanvas, scale: number) {
  const { width, height, feet } = unitFrame(art, 0, 0)
  const size = source.height
  const base = Math.round(size * baseline / cell)
  const step = Math.max(1, Math.round(poseHeight[art] / 24)) * scale
  for (const [view, keys] of views.entries()) {
    for (const [frame, [key, lift, crouch, lean]] of sequence.entries()) {
      const column = key === 'fallen' ? 23 : keys[key]
      const reverse = view >= 3 && view <= 5
      const flip = reverse !== (column === southeast.contact)
      const x = (view + .5) * width * scale
      const y = (frame * height + feet) * scale
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(flip ? -1 : 1, 1)
      // Keep gear on the same side during straight runs. Shift weight
      // between the two footfalls without reflecting a weapon or a shield.
      const sway = keys === north || keys === south ? Number(frame === 1) - Number(frame === 3) : 0
      ctx.translate(sway * step, -lift * step)
      ctx.transform(1, 0, -lean * step / base, 1 - crouch * step / base, 0, 0)
      ctx.drawImage(source, column * size, 0, size, size, -size / 2, -base, size, size)
      ctx.restore()
    }
  }
}

export async function unitAtlas({ race, order }: UnitCatalog, save: (name: string, page: OffscreenCanvas) => Promise<void>) {
  const sheet = sharp(fileURLToPath(new URL(`../art/${race}-poses.png`, import.meta.url)))
  const meta = await sheet.metadata()
  if (meta.width !== columns * cell || meta.height !== order.length * cell || !meta.hasAlpha) {
    throw new RangeError(`Invalid ${race} pose sheet. Expected ${columns} × ${order.length} transparent cells of ${cell}px.`)
  }
  const { canvas, ctx } = pixels(unitPageWidth, unitPageHeight)
  const figures = pixels(order.length * 112, 112)
  for (const { art } of order) {
    const { u, v, width, height } = unitFrame(art, 0, 0)
    const row = figureColumn[art]
    const scale = width <= 56 ? 4 : 2
    const size = Math.round(poseHeight[art] * cell / referenceHeight / 2) * 2
    const normal = await strip(sheet, row, size)
    ctx.save()
    ctx.translate(u, v)
    paint(ctx, art, normal, 1)
    ctx.restore()
    const detail = pixels(width * unitViews * scale, height * unitFrames * scale)
    paint(detail.ctx, art, await strip(sheet, row, size * scale), scale)
    await save(race + '-' + art + '-close', detail.canvas)
    const figure = await strip(sheet, row, 112)
    figures.ctx.drawImage(figure, 0, 0, 112, 112, row * 112, 6, 112, 112)
  }
  await save(race + '-figures', figures.canvas)
  return canvas
}
