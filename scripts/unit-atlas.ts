import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import sharp, { type Sharp } from 'sharp'
import { packClose } from './pack-close.ts'
import { unit as slot, unitFor, type UnitCatalog, type UnitArt } from '../src/content/units.ts'
import { bottomRows, contactInk, contactStrip } from '../src/rendering/contact.ts'
import { sentryTransform, unitTransforms } from '../src/rendering/unit-effects.ts'
import { paintUnitShadows } from './unit-shadows.ts'
import { parkedEngine } from './siege-idle.ts'
import { turnWheels } from './siege-wheels.ts'
import { judgeWings } from './judge-wings.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { figureColumn } from '../src/rendering/portrait-size.ts'
import { closeScale, poseHeight, sentryShot, sheetHeight, siegeMachine, unitFrame, unitPageWidth, unitPageHeight, unitViews, unitFrames, unitBands, type UnitBand, type FieldArt } from '../src/rendering/unit-sheet.ts'

const cell = 160
const columns = 24
const idleColumns = 9
const baseline = 128
const referenceHeight = 104
// Columns in the authored strips. Only the horizontal component is reflected.
const east = { stride: 10, opposite: 15, stand: 2, ready: 14, windup: 22, contact: 11 }
const southeast = { stride: 3, opposite: 16, stand: 1, ready: 0, windup: 18, contact: 2 }
const south = { stride: 12, opposite: 12, stand: 0, ready: 6, windup: 20, contact: 7 }
const north = { stride: 13, opposite: 13, stand: 4, ready: 8, windup: 21, contact: 9 }
const northeast = { stride: 1, opposite: 17, stand: 3, ready: 4, windup: 19, contact: 5 }
const views = [east, southeast, south, north, northeast]
const facing = [0, 1, 2, 1, 0, 4, 3, 4] as const
const facesWest = (view: number) => view >= 3 && view <= 5

const run = ['ready', 'stride', 'ready', 'opposite'] as const
const rest = ['sit', 'fallen', 'lie'] as const
const sequence = [...run, 'ready', 'windup', 'contact', 'contact', 'stand', 'stand', 'stand', ...rest] as const
// The machinery strips reserve the five standing views for loaded-arm recoil.
const machines = [...run, 'ready', 'windup', 'contact', 'stand', 'ready', 'ready', 'ready', ...rest] as const

function checkUnitDensity(race: UnitCatalog['race'], art: FieldArt, source: number, target: number): void {
  const maxScale = 1.2
  if (target / source > maxScale) {
    throw new RangeError(`${race} ${art} enlarges ${source}px to ${target}px. Draw at least ${Math.ceil(target / maxScale)}px per cell.`)
  }
}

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

function unitSource(race: UnitCatalog['race'], name: string) {
  const path = name.toLowerCase().replaceAll(' ', '-')
  return sharp(fileURLToPath(new URL(`../art/units/${race}-${path}.png`, import.meta.url)))
}

export async function standingArchers(race: UnitCatalog['race']) {
  const source = unitSource(race, unitFor(race, slot.archer).name)
  const { height: side } = await source.metadata()
  const size = Math.round(poseHeight[race].archer * cell / referenceHeight * closeScale * unitTransforms[sentryTransform][1] / 2) * 2
  const feet = Math.round(size * baseline / cell)
  const shots = await strip(source.clone().extract({ left: 0, top: 0, width: columns * side, height: side }), size, columns)
  // Clockwise atlas views in wall slot order: southwest, southeast, northeast, northwest.
  return Promise.all([3, 1, 7, 5].map(async view => {
    const index = facing[view]
    const column = columns + views[index].stand
    const pose = source.clone().extract({ left: column * side, top: 0, width: side, height: side })
    const stand = await strip(pose, size, 1)
    const [canvas, ...firing] = [undefined, 0, 1].map(recoil => {
      const { canvas, ctx } = pixels(size, size)
      const contact = views[index].contact
      const flip = facesWest(view) !== (recoil !== undefined && contact === southeast.contact)
      ctx.save()
      ctx.translate(size / 2, feet)
      ctx.scale(flip ? -1 : 1, 1 - (recoil ?? 0) * closeScale / feet)
      if (recoil === undefined) ctx.drawImage(stand, -size / 2, -feet)
      else paintSentry(ctx, race, index, shots, contact, stand, feet)
      ctx.restore()
      if (view >= 5) contactStrip(ctx, bottomRows(canvas), 0, 0, { thickness: 5, ink: contactInk }, (_, row) => row >= feet - 7)
      return canvas
    })
    return { canvas, feet, firing }
  }))
}

// In a 200-unit square, crop the lowered weapon out of the standing tunic, leaving the full boots
// below it. The five source views are east, southeast, south, north, northeast.
const tunics = {
  humans: [[0, 105], [0, 115], [0, 116], [84, 150], [0, 116]],
  demons: [[0, 119], [0, 120], [0, 117], [79, 150], [0, 118]],
}

function paintSentry(ctx: OffscreenCanvasRenderingContext2D, race: UnitCatalog['race'], index: number,
  shots: OffscreenCanvas, column: number, stand: OffscreenCanvas, base: number) {
  const size = stand.height
  const at = (n: number) => Math.round(size * n / 200)
  const human = race === 'humans'
  const seam = at(human ? 119 : 110), knees = at(140)
  const [left, right] = tunics[race][index].map(at)
  const offset = human && index === 0 ? at(16) : 0
  ctx.drawImage(shots, column * size, 0, size, seam, -size / 2 + offset, -base, size, seam)
  if (column === southeast.contact) ctx.scale(-1, 1)
  ctx.drawImage(stand, left, seam, right - left, knees - seam, left - size / 2, seam - base, right - left, knees - seam)
  ctx.drawImage(stand, 0, knees, size, size - knees, -size / 2, knees - base, size, size - knees)
  // The down-aimed claws extend past the belt on the two forward views.
  if (!human && (index === 1 || index === 2)) {
    const x = at(index === 1 ? 128 : 115)
    const h = at(index === 1 ? 148 : 122) - seam
    if (index === 1) ctx.scale(-1, 1)
    const start = index === 1 ? 0 : x
    ctx.drawImage(shots, column * size + start, seam, size - x, h, start - size / 2, seam - base, size - x, h)
  }
}

// Keep boots and hooves planted, moving the upper body as a single piece.
// Only the belt flexes, so helmets, faces and the Judge's halo stay rigid.
function shiftWeight(ctx: OffscreenCanvasRenderingContext2D, image: OffscreenCanvas, column: number, base: number,
  side: number, drop: number) {
  const size = image.height, left = column * size
  const belt = Math.round(size * .5), hip = Math.round(size * .67)
  ctx.drawImage(image, left, hip, size, size - hip, -size / 2, hip - base, size, size - hip)
  ctx.drawImage(image, left, 0, size, belt, side - size / 2, drop - base, size, belt)
  const span = hip - belt
  ctx.translate(-size / 2, hip - base)
  ctx.transform(1, 0, -side / span, 1 - drop / span, 0, 0)
  ctx.drawImage(image, left, belt, size, span, 0, -span, size, span)
}

// Both straight strides have raised wings. Take the downstroke from the rear
// dive, keeping the front horns, belly, tail and claws over the wing roots.
function harpyDownstroke(ctx: OffscreenCanvasRenderingContext2D, image: OffscreenCanvas, base: number) {
  const size = image.height
  ctx.translate(-size / 2, -base)
  ctx.scale(size / cell, size / cell)
  function layer(column: number, outline: number[]) {
    ctx.save()
    ctx.beginPath()
    for (let i = 0; i < outline.length; i += 2) ctx.lineTo(outline[i], outline[i + 1])
    ctx.clip()
    ctx.drawImage(image, column * size, 0, size, size, 0, 0, cell, cell)
    ctx.restore()
  }
  layer(north.contact, [0, 45, 59, 45, 72, 55, 88, 55, 101, 45, 160, 45,
    160, 123, 108, 123, 94, 74, 66, 74, 52, 123, 0, 123])
  layer(south.ready, [65, 40, 95, 40, 94, 55, 89, 65, 89, 83, 106, 87,
    106, 130, 45, 130, 45, 87, 71, 83, 71, 65, 66, 55])
}

function paint(ctx: OffscreenCanvasRenderingContext2D, race: UnitCatalog['race'], art: UnitArt, source: OffscreenCanvas, idle: readonly OffscreenCanvas[], scale: number, band: UnitBand) {
  const { width, height, feet } = unitFrame(art, 0, 0)
  const machine = siegeMachine(art, race)
  const judge = race === 'humans' && art === 'legendary'
  const asymmetric = race === 'humans' || art === 'archer'
  const step = Math.max(1, Math.round(poseHeight[race][art] / 24)) * scale
  for (let columnView = 0; columnView < band.views; columnView++) {
    const view = columnView + band.first, index = facing[view]
    const rear = Number(view >= 5)
    const poses = { ...views[index], sit: 5 + rear, lie: 7 + rear, fallen: 23 }
    const wingbeat = judge && (view === 2 || view === 6)
    for (const [row, frame] of band.poses.entries()) {
      const wall = frame >= sentryShot
      const key = (machine ? machines : sequence)[wall ? 6 + frame - sentryShot : frame]
      const resting = key === 'stand' || key === 'sit' || key === 'lie'
      const downstroke = art === 'flier' && race === 'demons' && key === 'opposite'
      const column = downstroke && view === 6 ? north.contact : poses[wingbeat && frame === 0 ? 'stride' : key]
      const image = resting ? idle[column] : source
      const size = image.height
      const base = Math.round(size * baseline / cell)
      const reverse = facesWest(view)
      // Shift asymmetric gear with the stride instead of swapping the weapon hand.
      const straight = poses.stride === poses.opposite && (key === 'stride' || key === 'opposite')
      const shift = straight && asymmetric && !machine && !judge ? (key === 'stride' ? step : -step) : 0
      const mirrorStep = straight && key === 'opposite' && !asymmetric && !downstroke
      const flip = reverse !== (mirrorStep || (key === 'contact' && column === southeast.contact))
      const x = (columnView + .5) * width * scale
      const y = (row * height + feet) * scale
      // Stagger the passing steps. Move the whole drawing so straight runs
      // preserve the same hand, connected knees and weapon tips.
      const lift = frame === 2 && !machine ? step : frame === 0 && art === 'legendary' ? scale : 0
      ctx.save()
      ctx.translate(x + shift, y - lift)
      ctx.scale(flip ? -1 : 1, 1)
      if (wingbeat && (frame === 1 || frame === 3)) {
        judgeWings(ctx, image, poses.ready, base, frame)
      } else if (machine && (frame === 2 || frame === 9 || frame === 10)) {
        ctx.save()
        parkedEngine(ctx, image, column, base, index, art, frame === 10 ? -scale : scale)
        ctx.restore()
      } else if (downstroke && view === 2) {
        harpyDownstroke(ctx, image, base)
      } else if (wall) {
        if (frame === sentryShot + 1) ctx.scale(1, 1 - step / base)
        paintSentry(ctx, race, index, image, column, idle[poses.stand], base)
      } else if (!machine && (frame === 4 || frame === 7 || frame === 9 || frame === 10)) {
        const side = frame === 7 ? 0 : frame === 9 ? step : -step
        shiftWeight(ctx, image, resting ? 0 : column, base, side, frame === 10 ? -step : step)
      } else {
        ctx.drawImage(image, resting ? 0 : column * size, 0, size, size, -size / 2, -base, size, size)
      }
      if (machine && frame < run.length) {
        ctx.translate(-size / 2, -base)
        turnWheels(ctx, image, poses.ready, index, art === 'engineer', frame)
      }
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
    const unit = unitSource(race, name)
    const { width: sourceWidth, height: side, hasAlpha } = await unit.metadata()
    if (sourceWidth !== (columns + idleColumns) * side || !hasAlpha) {
      throw new RangeError(`Invalid ${race} ${name} strip. Expected ${columns + idleColumns} transparent square cells.`)
    }
    const size = Math.round(poseHeight[race][art] * cell / referenceHeight / 2) * 2
    const actions = unit.clone().extract({ left: 0, top: 0, width: columns * side, height: side })
    const region = { width: idleColumns * side, height: side }
    const data = await unit.extract({ left: columns * side, top: 0, ...region }).ensureAlpha().raw().toBuffer()
    const idleRow = sharp(data, { raw: { ...region, channels: 4 } })
    async function drawings(resolution: number) {
      const target = size * resolution
      checkUnitDensity(race, art, side, target)
      const poses = await Promise.all(Array.from({ length: idleColumns }, (_, column) => {
        const crop = idleRow.clone().extract({ left: column * side, top: 0, width: side, height: side })
        return strip(crop, target, 1)
      }))
      return { actions: await strip(actions.clone(), target, columns), poses }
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
    checkUnitDensity(race, 'civilian', cell, size)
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
