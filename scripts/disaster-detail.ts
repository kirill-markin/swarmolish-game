import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { disasterCells, disasterStages } from '../src/rendering/disaster-painter.ts'
import { brushes, pixels, random } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'

const side = 512
const tau = 2 * Math.PI
const spells = ['armageddon', 'blackHole', 'cataclysm', 'moonfall'] as const
const embers = ['#863839', '#ea5d25', '#ffa732', '#ffec9a']
const foam = ['#15536a', '#288f9f', '#90ced0', '#fff6db']
const orbit = ['#502465', '#9c537a', '#ea9e62', '#fff2b0']

function sequence(ctx: OffscreenCanvasRenderingContext2D, source: CanvasImageSource, sheet: OffscreenCanvas,
  spell: typeof spells[number], stage: number) {
  const [row, anchor] = disasterCells[spell]
  const water = spell === 'moonfall', disk = spell === 'blackHole'
  const t = stage / disasterStages
  const key = Math.floor(stage / 2)
  const { line } = brushes(ctx)
  const palette = disk ? orbit : water ? foam : embers
  function pose(column: number, x: number, y: number, size: number) {
    ctx.drawImage(source, column * 640, row * 640, 640, 640, Math.round(x - size / 2), Math.round(y - size * anchor), size, size)
  }
  function stamp(name: 'dust' | 'smoke' | 'column' | 'arch' | 'ripples' | 'breaker', x: number, y: number, size: number) {
    const [cell, contact] = disasterCells[name]
    const width = sheet.width / 4
    ctx.drawImage(sheet, cell % 4 * width, sheet.width + Math.floor((cell - 4) / 4) * width, width, width,
      Math.round(x - size / 2), Math.round(y - size * contact), size, size)
  }

  // Draw the same arcs on either side of the plume, split at ground depth.
  // The disk's two currents complete whole revolutions over the loop.
  function ejecta(front: boolean) {
    const pick = random(1147 + row)
    for (let i = 0; i < (disk ? 20 : 40); i++) {
      const start = pick(100) / 100
      const angle = i * 2.4 + (disk ? t * tau * (i % 3 ? 1 : 2) : 0)
      const reach = 128 + pick(106)
      const height = 60 + pick(water ? 204 : 245)
      const age = (t + .12 - start * .36) * 1.36
      if ((Math.sin(angle) >= 0) !== front || !disk && (age <= 0 || age > 1)) continue
      const size = disk ? (i % 3 === 0 ? 8 : 4) : (i % 4 ? 2 : 4)
      let u = 0, v = 0
      for (let k = 11; k >= 0; k--) {
        const f = Math.max(0, age - k * .004)
        const r = disk ? reach - k * 1.2 : reach * (.32 + .68 * f)
        const a = disk ? angle - k * .032 : angle
        const rise = disk ? 30 * Math.sin(start * tau + t * tau) : height * 4 * f * (1 - f)
        const x = r * Math.cos(a), y = r * Math.sin(a) * projection - rise
        if (k < 11) line(u, v, x, y, palette[3 - Math.floor(k / 3)], Math.ceil(size * (1 - k / 11)))
        u = x
        v = y
      }
      if (disk && i < 5) {
        ctx.save()
        ctx.translate(u, v)
        ctx.rotate(angle + t * tau)
        stamp(i === 0 ? 'arch' : 'column', 0, 0, 48)
        ctx.restore()
      }
    }
  }

  ejecta(false)
  if (disk) {
    pose(key, 0, 0, side)
  } else if (stage === 1 || stage === 3) {
    // The next column rises through the back of the old explosion. Keep
    // the front bank rooted as the plume overtakes it.
    pose(key + 1, 0, -12, stage === 1 ? 358 : 448)
    pose(key, 0, 0, side)
  } else if (stage === 5) {
    if (water) {
      for (const sign of [-1, 1]) {
        ctx.save()
        ctx.scale(sign, 1)
        stamp('breaker', -112, -15, 272)
        ctx.restore()
      }
    } else {
      pose(2, 0, -28, 476)
    }
    pose(3, 0, 0, 456)
  } else if (stage === 7) {
    if (water) {
      stamp('ripples', 0, 0, side)
      pose(3, 0, 0, 352)
    } else {
      stamp('dust', 0, 0, side)
      pose(3, 0, -36, 484)
      stamp('smoke', 0, 0, 400)
    }
  } else {
    pose(key, 0, 0, side)
  }
  ejecta(true)
}

export async function disasterDetail(sheet: OffscreenCanvas): Promise<OffscreenCanvas> {
  const source = sharp(fileURLToPath(new URL('../art/disaster-detail.png', import.meta.url)))
  const { width, height, hasAlpha } = await source.metadata()
  if (!hasAlpha || width !== 2560 || height !== 2560) {
    throw new RangeError('Expected a transparent 4 × 4 disaster sheet with 640px frames')
  }
  const image = await loadImage(await source.toBuffer()) as unknown as CanvasImageSource
  const { canvas, ctx } = pixels(side * disasterStages, side * spells.length)
  for (const spell of spells) {
    const [row, anchor] = disasterCells[spell]
    for (let stage = 0; stage < disasterStages; stage++) {
      ctx.setTransform(1, 0, 0, 1, side * (stage + .5), side * (row + anchor))
      sequence(ctx, image, sheet, spell, stage)
    }
  }
  const raw = { width: canvas.width, height: canvas.height, channels: 4 as const }
  const page = ctx.getImageData(0, 0, raw.width, raw.height)
  const indexed = await sharp(page.data, { raw }).png({ palette: true, colours: 256, dither: 0 }).toBuffer()
  page.data.set(await sharp(indexed).ensureAlpha().raw().toBuffer())
  ctx.putImageData(page, 0, 0)
  return canvas
}
