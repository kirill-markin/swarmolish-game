import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { pulse, pulseTile } from '../src/rendering/abilities.ts'
import { paintIndicators } from '../src/rendering/magic-art.ts'
import { greatSpells, indicators, magicCells, motes, moteSize, moteX, sigils, sigilSize, sigilX, type Sigil } from '../src/rendering/magic-tiles.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { abilityY, atlasWidth } from '../src/rendering/sheet.ts'
import { cell, projectGreatSpells, projectMagic } from './magic-projection.ts'

const columns = 8, rows = 5
const pulses = ['wideBrush', 'sappers'] as const

const large = new Set<Sigil>([...greatSpells, ...indicators.filter(kind => kind !== 'star')])
function tile(kind: Sigil) {
  return { u: sigilX[kind], v: abilityY, width: sigilSize, height: sigilSize }
}

export async function largeMagicStrip(scale: number) {
  const source = sharp(fileURLToPath(new URL('../art/great-spells.png', import.meta.url)))
  const { width, height, hasAlpha } = await source.metadata()
  if (width !== 1254 || height !== width || !hasAlpha) throw new RangeError('Expected the transparent 2 × 2 great spells sheet')
  const raw = { width, height, channels: 4 as const }
  const image = sharp(projectGreatSpells(await source.raw().toBuffer(), width), { raw })
  const size = sigilSize * scale
  const page = pixels(2 * size, 2 * size)
  const data = page.ctx.createImageData(2 * size, 2 * size)
  data.data.set(await image.resize(2 * size).raw().toBuffer())
  page.ctx.putImageData(data, 0, 0)
  function paint(brush: Brush) {
    paintIndicators(brush, abilityY)
    greatSpells.forEach((kind, i) => {
      brush.ctx.drawImage(page.canvas, i % 2 * size, Math.floor(i / 2) * size, size, size,
        sigilX[kind], abilityY, sigilSize, sigilSize)
    })
  }
  return { tiles: Array.from(large, tile), paint }
}

export async function magicStrip(scale: number) {
  const fields = scale === 1 ? await largeMagicStrip(scale) : undefined
  const particles = sharp(fileURLToPath(new URL('../art/spell-particles.png', import.meta.url)))
  const side = scale * moteSize
  const dust = pixels(4 * side, 2 * side)
  const accents = dust.ctx.createImageData(4 * side, 2 * side)
  accents.data.set(await particles.resize(4 * side, 2 * side, { fit: 'fill' }).ensureAlpha().raw().toBuffer())
  dust.ctx.putImageData(accents, 0, 0)
  const source = sharp(fileURLToPath(new URL('../art/magic.png', import.meta.url)))
  const meta = await source.metadata()
  if (meta.width !== columns * cell || meta.height !== rows * cell || !meta.hasAlpha) {
    throw new RangeError('Expected an 8 × 5 transparent magic sheet with 256px cells')
  }
  const raw = { width: meta.width, height: meta.height, channels: 4 as const }
  const projected = sharp(projectMagic(await source.ensureAlpha().raw().toBuffer(), raw.width), { raw })
  const size = sigilSize * scale
  const page = pixels(columns * size, rows * size)
  const image = page.ctx.createImageData(page.canvas.width, page.canvas.height)
  image.data.set(await projected.resize(page.canvas.width, page.canvas.height).raw().toBuffer())
  page.ctx.putImageData(image, 0, 0)
  const tiles = [
    ...sigils.filter(kind => fields || !large.has(kind)).map(tile),
    ...motes.map(kind => ({ u: moteX[kind], v: abilityY + sigilSize, width: moteSize, height: moteSize })),
    ...pulses.flatMap(kind => Array.from({ length: pulse.frames }, (_, i) => {
      const { u, v } = pulseTile(kind, i)
      return { u, v: abilityY + v, width: pulse.size, height: pulse.size }
    })),
  ]
  if (tiles.some(tile => tile.u + tile.width > atlasWidth)) throw new RangeError('Magic strip exceeds scenery atlas')
  function paint(brush: Brush) {
    if (fields) fields.paint(brush)
    else paintIndicators(brush, abilityY)
    const { ctx } = brush
    motes.forEach((kind, i) => {
      ctx.drawImage(dust.canvas, i % 4 * side, Math.floor(i / 4) * side, side, side,
        moteX[kind], abilityY + sigilSize, moteSize, moteSize)
    })
    magicCells.forEach((kind, i) => {
      const x = i % columns * size, y = Math.floor(i / columns) * size
      if (kind !== 'wideBrush' && kind !== 'sappers') {
        if (large.has(kind)) return
        ctx.drawImage(page.canvas, x, y, size, size, sigilX[kind], abilityY, sigilSize, sigilSize)
        return
      }
      ctx.save()
      for (let frame = 0; frame < pulse.frames; frame++) {
        const { u, v } = pulseTile(kind, frame)
        const t = frame / (pulse.frames - 1)
        const span = Math.round(pulse.size * (.5 + .5 * Math.min(1, t * 1.8)))
        const lift = kind === 'wideBrush' ? Math.round(pulse.feet * (1 - span / pulse.size)) : (pulse.size - span) / 2
        ctx.globalAlpha = Math.min(1, (pulse.frames - frame) / 3)
        ctx.drawImage(page.canvas, x, y, size, size, u + (pulse.size - span) / 2, abilityY + v + lift, span, span)
      }
      ctx.restore()
    })
  }
  return { tiles, paint }
}
