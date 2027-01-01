import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { disasterCells, disasterStages } from '../src/rendering/disaster-painter.ts'
import { brushes, pixels, random } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'
import { accretion, horizon, surge } from './disaster-currents.ts'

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
  const { line } = brushes(ctx)
  const palette = disk ? orbit : water ? foam : embers
  function pose(column: number, x: number, y: number, size: number) {
    ctx.drawImage(source, column * 640, row * 640, 640, 640, Math.round(x - size / 2), Math.round(y - size * anchor), size, size)
  }
  function stamp(name: 'dust' | 'smoke' | 'flash' | 'plume' | 'ash' | 'fireball' | 'splash' | 'column' | 'arch' | 'ripples' | 'breaker', x: number, y: number, size: number) {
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
      const size = disk ? (i % 3 === 0 ? 5 : 3) : (i % 4 ? 2 : 4)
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
      if (disk && i < 6) {
        ctx.save()
        ctx.translate(u, v)
        ctx.rotate(angle + t * tau)
        stamp(i % 3 ? 'column' : 'arch', 0, 0, Math.min(115 - i * 5, (250 - Math.abs(u)) * 1.65))
        ctx.restore()
      }
    }
  }

  if (disk) accretion(ctx, t)
  ejecta(false)
  if (disk) {
    horizon(ctx, source, row, stage % 4)
  } else if (stage % 2 === 0) {
    pose(stage / 2, 0, 0, side)
  } else if (water) {
    stamp('ripples', 0, 0, 260 + 36 * stage)
    if (stage === 1) {
      stamp('splash', 0, -58, 324)
      pose(0, 0, 0, 496)
    } else if (stage < 7) {
      for (const sign of [-1, 1]) {
        ctx.save()
        ctx.scale(sign, 1)
        stamp('breaker', stage === 3 ? -83 : -119, stage === 3 ? -44 : -9, stage === 3 ? 300 : 254)
        ctx.restore()
      }
      if (stage === 3) pose(1, 0, 0, 428)
      else stamp('splash', 0, 0, 285)
    }
  } else if (spell === 'cataclysm') {
    if (stage === 1) {
      stamp('flash', 0, 0, 412)
    } else if (stage === 3) {
      stamp('plume', 0, 0, 412)
    } else if (stage === 5) {
      stamp('ash', 0, -31, 470)
      stamp('fireball', 0, 0, 278)
    } else {
      stamp('ash', 23, -82, 374)
      stamp('smoke', 0, 0, 470)
    }
  } else if (stage === 1) {
    pose(1, 0, 0, 398)
    stamp('fireball', 0, 0, 271)
  } else if (stage === 3) {
    stamp('fireball', -16, -106, 387)
    pose(1, 0, 0, 493)
  } else if (stage === 5) {
    pose(2, 0, -31, 493)
    stamp('smoke', 0, 0, 481)
  } else {
    stamp('dust', 0, 0, side)
    stamp('smoke', -21, -71, 425)
    stamp('smoke', 0, 0, 379)
  }
  if (water || spell === 'armageddon') surge(ctx, t, water)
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
