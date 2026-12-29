import { fileURLToPath } from 'node:url'
import { writeFile } from 'node:fs/promises'
import sharp, { type Sharp } from 'sharp'
import { paintStudies } from './unit-studies.ts'
import type { Registration, MacroLayout } from '../src/rendering/macro-unit-layout.ts'
import { packClose } from './pack-close.ts'
import type { UnitCatalog, UnitArt } from '../src/content/units.ts'
import { paintUnitShadows } from './unit-shadows.ts'
import { idleScales } from './idle-scales.ts'
import { checkUnitDensity } from './art-density.ts'
import { residentArt, residentCell } from './resident-art.ts'
import { runSteps } from './run-steps.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { figureColumn } from '../src/rendering/portrait-size.ts'
import { closeScale, poseHeight, sheetHeight, unitFrame, unitPageWidth, unitPageHeight, unitViews, unitFrames, type FieldArt } from '../src/rendering/unit-sheet.ts'

const cell = 160
const columns = 24
const baseline = 128
const referenceHeight = 104
const largeCells: Partial<Record<UnitArt, number>> = {
  infantryElite: 224, fast: 224, flier: 224, guard0: 288, veteranGuard: 384, eliteGuard: 384, legendary: 448,
}
const restCell = 512
// Row order in rest.png, using one-based columns from the idle sheets.
const restStudy: readonly [UnitCatalog['race'], UnitArt, number][] = [
  ['demons', 'archerElite', 6], ['demons', 'archerElite', 8], ['demons', 'archerElite', 9],
  ['demons', 'engineer', 9], ['humans', 'archerElite', 8], ['humans', 'archerElite', 9],
]

// Columns in the authored strips. Only the horizontal component is reflected.
const east = { stand: 2, ready: 14, windup: 22, contact: 11 }
const southeast = { stand: 1, ready: 0, windup: 18, contact: 2 }
const south = { stand: 0, ready: 6, windup: 20, contact: 7 }
const north = { stand: 4, ready: 8, windup: 21, contact: 9 }
const northeast = { stand: 3, ready: 4, windup: 19, contact: 5 }
const views = [east, southeast, south, north, northeast]
const facing = [0, 1, 2, 1, 0, 4, 3, 4] as const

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

function paint(ctx: OffscreenCanvasRenderingContext2D, race: UnitCatalog['race'], art: UnitArt, source: OffscreenCanvas, idle: readonly OffscreenCanvas[], scale: number) {
  const { width, height, feet } = unitFrame(art, 0, 0)
  const step = Math.max(1, Math.round(poseHeight[art] / 24)) * scale
  const registration: Registration[] = []
  for (const [view, index] of facing.entries()) {
    const rear = Number(view >= 5)
    const poses = { ...views[index], sit: 5 + rear, lie: 7 + rear, fallen: 23 }
    for (const [frame, [key, crouch, lean]] of sequence.entries()) {
      const resting = key === 'stand' || key === 'sit' || key === 'lie'
      const [column, dx, dy] = key === 'stride'
        ? runSteps[race][art][index][frame === 1 ? 0 : 1]
        : [poses[key], 0, frame < 4 && art === 'legendary' ? -2 : 0]
      const image = resting ? idle[column] : source
      const size = image.height
      const base = Math.round(size * baseline / cell)
      const reverse = view >= 3 && view <= 5
      const flip = reverse !== (!resting && (column < 0 || column === southeast.contact))
      const x = (view + .5) * width * scale
      const y = (frame * height + feet) * scale
      const offset = (reverse ? -1 : 1) * Math.round(dx * scale / 4)
      const lift = Math.round(dy * scale / 4)
      registration[frame * unitViews + view] = [resting ? columns + column : Math.abs(column),
        offset, lift, flip ? -size : size, base, lean * step, crouch * step]
      ctx.save()
      ctx.translate(x + offset, y + lift)
      ctx.scale(flip ? -1 : 1, 1)
      ctx.transform(1, 0, -lean * step / base, 1 - crouch * step / base, 0, 0)
      ctx.drawImage(image, resting ? 0 : Math.abs(column) * size, 0, size, size, -size / 2, -base, size, size)
      ctx.restore()
    }
  }
  return registration
}

export async function unitAtlas({ race, order }: UnitCatalog, gaze: OffscreenCanvas, save: (name: string, page: OffscreenCanvas) => Promise<void>) {
  const sheet = sharp(fileURLToPath(new URL(`../art/${race}-poses.png`, import.meta.url)))
  const idle = sharp(fileURLToPath(new URL(`../art/${race}-idle.png`, import.meta.url)))
  const study = sharp(fileURLToPath(new URL('../art/units/rest.png', import.meta.url)))
  const studyMeta = await study.metadata()
  if (studyMeta.width !== 3 * restCell || studyMeta.height !== 2 * restCell || !studyMeta.hasAlpha) {
    throw new RangeError('Invalid rest study. Expected 3 × 2 transparent cells of 512px.')
  }
  const rest = await idle.metadata()
  if (rest.width !== 9 * cell || rest.height !== order.length * cell || !rest.hasAlpha) {
    throw new RangeError(`Invalid ${race} idle sheet`)
  }
  const meta = await sheet.metadata()
  if (meta.width !== columns * cell || meta.height !== order.length * cell || !meta.hasAlpha) {
    throw new RangeError(`Invalid ${race} pose sheet. Expected ${columns} × ${order.length} transparent cells of ${cell}px.`)
  }
  const { canvas, ctx } = pixels(unitPageWidth, unitPageHeight)
  const figures = pixels(order.length * 112, 112)
  async function publish<T extends { canvas: OffscreenCanvas }>(art: FieldArt, bake: (scale: number) => Promise<T>) {
    const { u, v } = unitFrame(art, 0, 0)
    ctx.drawImage((await bake(1)).canvas, u, v)
    const name = race + '-' + art + '-close'
    const packed = await bake(closeScale)
    const close = packClose(packed.canvas, art, closeScale)
    await save(name, close.canvas)
    await writeFile(new URL(`../src/generated/${name}.json`, import.meta.url), JSON.stringify(close.layout))
    return packed
  }

  for (const { art, runFps } of order) {
    const { width } = unitFrame(art, 0, 0)
    const row = figureColumn[art]
    const large = largeCells[art]
    const side = large ?? cell
    const scales = idleScales[race][art]
    const unit = large ? sharp(fileURLToPath(new URL(`../art/units/${race}-${art}.png`, import.meta.url))) : undefined
    if (unit) {
      const meta = await unit.metadata()
      if (meta.width !== (columns + scales.length) * side || meta.height !== side || !meta.hasAlpha) {
        throw new RangeError(`Invalid ${race} ${art} strip. Expected ${columns + scales.length} transparent ${side}px cells.`)
      }
    }
    const size = Math.round(poseHeight[art] * cell / referenceHeight / 2) * 2
    const top = unit ? 0 : row * cell
    const actions = (unit ?? sheet).clone().extract({ left: 0, top, width: columns * side, height: side })
    const region = { width: scales.length * side, height: side }
    const data = await (unit ?? idle).clone().extract({ left: unit ? columns * side : 0, top, ...region }).ensureAlpha().raw().toBuffer()
    const idleRow = sharp(data, { raw: { ...region, channels: 4 } })
    const idleSources = scales.map((percent, column) => {
      const index = restStudy.findIndex(([faction, role, pose]) => faction === race && role === art && pose === column + 1)
      const crop = index < 0
        ? idleRow.clone().extract({ left: column * side, top: 0, width: side, height: side })
        : study.clone().extract({ left: index % 3 * restCell, top: Math.floor(index / 3) * restCell, width: restCell, height: restCell })
      return { crop, percent, sourceSize: index < 0 ? side : restCell }
    })
    async function bake(resolution: number) {
      checkUnitDensity(race, art, null, side, size * resolution)
      const page = pixels(width * unitViews * resolution, sheetHeight(art) * resolution)
      // Resize each drawing once from its source. Even cell widths keep the pivot on a pixel.
      const poses = await Promise.all(idleSources.map(({ crop, percent, sourceSize }, column) => {
        const target = 2 * Math.round(size * resolution * percent / 200)
        checkUnitDensity(race, art, column + 1, sourceSize, target)
        return strip(crop.clone(), target, 1)
      }))
      const posesTable = paint(page.ctx, race, art, await strip(actions.clone(), size * resolution, columns), poses, resolution)
      paintUnitShadows(page.canvas, art, resolution)
      return { canvas: page.canvas, poses: posesTable }
    }
    const packed = await publish(art, bake)
    const rests = await Promise.all(idleSources.map(({ crop, sourceSize }) => strip(crop, sourceSize, 1)))
    const studies = paintStudies(race, art, await strip(actions.clone(), side, columns), rests, gaze)
    const macro = race + '-' + art + '-macro'
    const layout: MacroLayout = { side: studies.side, drawings: studies.drawings, poses: packed.poses, fps: runFps }
    await save(macro, studies.canvas)
    await writeFile(new URL(`../src/generated/${macro}.json`, import.meta.url), JSON.stringify(layout))
    const figure = await strip(actions, 112, columns)
    figures.ctx.drawImage(figure, 0, 0, 112, 112, row * 112, 6, 112, 112)
  }
  const residents = residentArt(race)
  const { width, height } = residents
  const { data } = residents.getContext('2d')!.getImageData(0, 0, width, height)
  const original = sharp(data, { raw: { width, height, channels: 4 } })
  await publish('civilian', async resolution => {
    const size = unitFrame('civilian', 0, 0).width * resolution
    const page = pixels(size * unitViews, sheetHeight('civilian') * resolution)
    for (let frame = 0; frame < unitFrames; frame++) {
      checkUnitDensity(race, 'civilian', frame < 8 ? null : frame + 1, residentCell, size)
      const row = original.clone().extract({ left: 0, top: frame * residentCell, width, height: residentCell })
      page.ctx.drawImage(await strip(row, size, unitViews), 0, frame * size)
    }
    paintUnitShadows(page.canvas, 'civilian', resolution)
    return page
  })
  await save(race + '-figures', figures.canvas)
  return canvas
}
