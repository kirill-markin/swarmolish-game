import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { kingdom, upgrades } from '../src/emblem-layout.ts'
import { pixels } from '../src/rendering/pixels.ts'

const standard = { ...upgrades, name: 'emblems', cell: 384 }
const heraldry = { ...kingdom, name: 'kingdom-emblems', cell: 256 }

async function sheet(layout: typeof standard, size: number, first = 0, width = layout.columns, height = layout.rows) {
  const { columns, rows, cell, name } = layout
  const source = sharp(fileURLToPath(new URL(`../art/${name}.png`, import.meta.url)))
  const meta = await source.metadata()
  if (meta.width !== columns * cell || meta.height !== rows * cell || !meta.hasAlpha) {
    throw new RangeError(`Expected ${columns} × ${rows} transparent cells of ${cell}px in ${name}.png`)
  }
  const w = width * size, h = height * size
  const data = await source.extract({
    left: first % columns * cell, top: Math.floor(first / columns) * cell, width: width * cell, height: height * cell,
  }).resize(w, h).raw().toBuffer()
  for (let a = 3; a < data.length; a += 4) data[a] = data[a] < 100 ? 0 : 255
  const indexed = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .png({ palette: true, colours: 256, dither: 0 }).toBuffer()
  const page = pixels(w, h)
  const image = page.ctx.createImageData(w, h)
  image.data.set(await sharp(indexed).ensureAlpha().raw().toBuffer())
  page.ctx.putImageData(image, 0, 0)
  return page.canvas
}

export function emblemAtlas() {
  return sheet(standard, 128)
}

export function kingdomAtlas() {
  return sheet(heraldry, 128)
}

// The two opening shortcuts can load before the full upgrade tree.
export function recallAtlas() {
  return sheet(standard, 48, 26, 2, 1)
}
