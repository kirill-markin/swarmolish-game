import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import sharp, { type Sharp } from 'sharp'
import { packClose } from './pack-close.ts'
import type { UnitCatalog, UnitArt } from '../src/content/units.ts'
import { paintUnitShadows } from './unit-shadows.ts'
import { idleScales } from './idle-scales.ts'
import { checkUnitDensity } from './art-density.ts'
import { runSteps } from './run-steps.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { figureColumn } from '../src/rendering/portrait-size.ts'
import { closeScale, poseHeight, sheetHeight, unitFrame, unitPageWidth, unitPageHeight, unitViews, unitFrames, unitBands, type UnitBand, type FieldArt } from '../src/rendering/unit-sheet.ts'

const cell = 160
const columns = 24
const baseline = 128
const referenceHeight = 104
// Columns in the authored strips. Only the horizontal component is reflected.
const east = { stand: 2, ready: 14, windup: 22, contact: 11 }
const southeast = { stand: 1, ready: 0, windup: 18, contact: 2 }
const south = { stand: 0, ready: 6, windup: 20, contact: 7 }
const north = { stand: 4, ready: 8, windup: 21, contact: 9 }
const northeast = { stand: 3, ready: 4, windup: 19, contact: 5 }
const views = [east, southeast, south, north, northeast]
const facing = [0, 1, 2, 1, 0, 4, 3, 4] as const
const facesWest = (view: number) => view >= 3 && view <= 5

// Passing poses, attack, idle gestures and fall. Both strides use per-unit anchors.
const sequence = [
  ['ready', 0, 0], ['stride', 0, 0], ['ready', 0, 0], ['stride', 0, 0],
  ['ready', 1, -1], ['windup', 0, 0], ['contact', 0, 0], ['contact', 1, 0],
  ['stand', 0, 0], ['stand', 1, 1], ['stand', -1, -1], ['sit', 0, 0],
  ['fallen', 0, 0], ['lie', 0, 0],
] as const

async function strip(crop: Sharp, size: number, columns: number) {
  const width = columns * size
  const small = size < 96
  const rowImage = crop.resize(width, size, { fit: 'fill', kernel: small ? 'lanczos3' : 'nearest' })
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

function paint(ctx: OffscreenCanvasRenderingContext2D, race: UnitCatalog['race'], art: UnitArt, source: OffscreenCanvas, idle: readonly OffscreenCanvas[], scale: number, band: UnitBand) {
  const { width, height, feet } = unitFrame(art, 0, 0)
  const step = Math.max(1, Math.round(poseHeight[race][art] / 24)) * scale
  for (let columnView = 0; columnView < band.views; columnView++) {
    const view = columnView + band.first, index = facing[view]
    const rear = Number(view >= 5)
    const poses = { ...views[index], sit: 5 + rear, lie: 7 + rear, fallen: 23 }
    for (const [row, frame] of band.poses.entries()) {
      const [key, crouch, lean] = sequence[frame]
      const resting = key === 'stand' || key === 'sit' || key === 'lie'
      const [column, dx, dy] = key === 'stride'
        ? runSteps[race][art][index][frame === 1 ? 0 : 1]
        : [poses[key], 0, frame < 4 && art === 'legendary' ? -4 : 0]
      const image = resting ? idle[column] : source
      const size = image.height
      const base = Math.round(size * baseline / cell)
      const reverse = facesWest(view)
      const flip = reverse !== (!resting && (column < 0 || column === southeast.contact))
      const x = (columnView + .5) * width * scale
      const y = (row * height + feet) * scale
      ctx.save()
      ctx.translate(x + (reverse ? -1 : 1) * Math.round(dx * scale / 4), y + Math.round(dy * scale / 4))
      ctx.scale(flip ? -1 : 1, 1)
      ctx.transform(1, 0, -lean * step / base, 1 - crouch * step / base, 0, 0)
      ctx.drawImage(image, resting ? 0 : Math.abs(column) * size, 0, size, size, -size / 2, -base, size, size)
      ctx.restore()
    }
  }
}

export async function unitAtlas({ race, order }: UnitCatalog, output: URL, save: (name: string, page: OffscreenCanvas) => Promise<void>) {
  const { canvas, ctx } = pixels(unitPageWidth, unitPageHeight)
  const figures = pixels(order.length * 112, 112)
  async function publish(art: FieldArt, bake: (scale: number, band: UnitBand) => Promise<OffscreenCanvas>) {
    const { u, v, width } = unitFrame(art, 0, 0)
    for (const band of unitBands(art)) {
      ctx.drawImage(await bake(1, band), u + band.first * width, v)
      const name = race + '-' + band.name
      const close = packClose(await bake(closeScale, band), art, closeScale)
      await save(name, close.canvas)
      await writeFile(new URL(name + '.json', output), JSON.stringify(close.layout))
    }
  }

  for (const { art, name } of order) {
    const { width } = unitFrame(art, 0, 0)
    const row = figureColumn[art]
    const scales = idleScales[race][art]
    const path = name.toLowerCase().replaceAll(' ', '-')
    const unit = sharp(fileURLToPath(new URL(`../art/units/${race}-${path}.png`, import.meta.url)))
    const { width: sourceWidth, height: side, hasAlpha } = await unit.metadata()
    if (sourceWidth !== (columns + scales.length) * side || !hasAlpha) {
      throw new RangeError(`Invalid ${race} ${name} strip. Expected ${columns + scales.length} transparent square cells.`)
    }
    const size = Math.round(poseHeight[race][art] * cell / referenceHeight / 2) * 2
    const actions = unit.clone().extract({ left: 0, top: 0, width: columns * side, height: side })
    const region = { width: scales.length * side, height: side }
    const data = await unit.extract({ left: columns * side, top: 0, ...region }).ensureAlpha().raw().toBuffer()
    const idleRow = sharp(data, { raw: { ...region, channels: 4 } })
    async function drawings(resolution: number) {
      checkUnitDensity(race, art, null, side, size * resolution)
      const poses = await Promise.all(scales.map((percent, column) => {
        const target = 2 * Math.round(size * resolution * percent / 200)
        checkUnitDensity(race, art, column + 1, side, target)
        const crop = idleRow.clone().extract({ left: column * side, top: 0, width: side, height: side })
        return strip(crop, target, 1)
      }))
      return { actions: await strip(actions.clone(), size * resolution, columns), poses }
    }
    const normal = await drawings(1)
    const close = await drawings(closeScale)
    async function bake(resolution: number, band: UnitBand) {
      const page = pixels(width * band.views * resolution, sheetHeight(art) * resolution)
      const images = resolution === 1 ? normal : close
      paint(page.ctx, race, art, images.actions, images.poses, resolution, band)
      paintUnitShadows(page.canvas, race, art, resolution, band.poses)
      return page.canvas
    }
    await publish(art, bake)
    const figure = await strip(actions, 112, columns)
    figures.ctx.drawImage(figure, 0, 0, 112, 112, row * 112, 6, 112, 112)
  }
  const residents = sharp(fileURLToPath(new URL(`../art/units/${race}-civilian.png`, import.meta.url)))
  const residentMeta = await residents.metadata()
  if (residentMeta.width !== views.length * cell || residentMeta.height !== unitFrames * cell || !residentMeta.hasAlpha) {
    throw new RangeError(`Invalid ${race} resident sheet. Expected ${views.length} × ${unitFrames} transparent cells of ${cell}px.`)
  }
  await publish('civilian', async (resolution, band) => {
    const size = unitFrame('civilian', 0, 0).width * resolution
    checkUnitDensity(race, 'civilian', null, cell, size)
    const page = pixels(size * unitViews, sheetHeight('civilian') * resolution)
    for (let frame = 0; frame < unitFrames; frame++) {
      const row = residents.clone().extract({ left: 0, top: frame * cell, width: views.length * cell, height: cell })
      const source = await strip(row, size, views.length)
      for (const [view, column] of facing.entries()) {
        page.ctx.save()
        page.ctx.translate((view + .5) * size, frame * size)
        page.ctx.scale(facesWest(view) ? -1 : 1, 1)
        page.ctx.drawImage(source, column * size, 0, size, size, -size / 2, 0, size, size)
        page.ctx.restore()
      }
    }
    paintUnitShadows(page.canvas, race, 'civilian', resolution, band.poses)
    return page.canvas
  })
  await save(race + '-figures', figures.canvas)
  return canvas
}
