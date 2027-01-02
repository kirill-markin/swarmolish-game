import { fileURLToPath } from 'node:url'
import sharp, { type Sharp } from 'sharp'
import { pulse, pulseTile } from '../src/rendering/abilities.ts'
import { paintIndicators } from '../src/rendering/magic-art.ts'
import { greatSpells, iceBoulders, indicators, magicCells, motes, moteSize, moteX, sigils, sigilSize, sigilX, type Sigil } from '../src/rendering/magic-tiles.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { abilityY, atlasWidth } from '../src/rendering/sheet.ts'
import type { SpellArt } from './spell-detail.ts'

const columns = 8, rows = 5
const pulses = ['wideBrush', 'sappers'] as const

const large = new Set<Sigil>([...greatSpells, ...indicators.filter(kind => kind !== 'star')])
function tile(kind: Sigil) {
  return { u: sigilX[kind], v: abilityY, width: sigilSize, height: sigilSize }
}

const particleTiles = motes.map(kind => ({ u: moteX[kind], v: abilityY + sigilSize, width: moteSize, height: moteSize }))

export async function largeMagicStrip(art: SpellArt, scale: number) {
  const particles = sharp(fileURLToPath(new URL('../art/spell-particles.png', import.meta.url)))
  const side = scale * moteSize
  const dust = pixels(4 * side, 2 * side)
  const accents = dust.ctx.createImageData(4 * side, 2 * side)
  accents.data.set(await particles.resize(4 * side, 2 * side, { fit: 'fill' }).ensureAlpha().raw().toBuffer())
  dust.ctx.putImageData(accents, 0, 0)
  function paint(brush: Brush) {
    const { ctx } = brush
    motes.forEach((kind, i) => {
      ctx.drawImage(dust.canvas, i % 4 * side, Math.floor(i / 4) * side, side, side,
        moteX[kind], abilityY + sigilSize, moteSize, moteSize)
    })
    paintIndicators(brush, abilityY)
    for (const kind of greatSpells) {
      brush.ctx.drawImage(art.get(kind)!, sigilX[kind], abilityY, sigilSize, sigilSize)
    }
  }
  return { tiles: [...Array.from(large, tile), ...particleTiles], paint }
}

export async function magicStrip(scale: number, art: SpellArt, magic: Sharp) {
  const fields = scale === 1 ? await largeMagicStrip(art, scale) : undefined
  const size = sigilSize * scale
  const page = pixels(columns * size, rows * size)
  const image = page.ctx.createImageData(page.canvas.width, page.canvas.height)
  image.data.set(await magic.clone().resize(page.canvas.width, page.canvas.height).raw().toBuffer())
  page.ctx.putImageData(image, 0, 0)
  const tiles = [
    ...sigils.filter(kind => fields || !large.has(kind)).map(tile),
    ...(fields ? particleTiles : []),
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
    for (const kind of iceBoulders) ctx.drawImage(art.get(kind)!, sigilX[kind], abilityY, sigilSize, sigilSize)
    magicCells.forEach((kind, i) => {
      const x = i % columns * size, y = Math.floor(i / columns) * size
      if (kind !== 'wideBrush' && kind !== 'sappers') {
        if (kind === 'iceWall' || large.has(kind)) return
        const painting = art.get(kind)
        if (painting) ctx.drawImage(painting, sigilX[kind], abilityY, sigilSize, sigilSize)
        else ctx.drawImage(page.canvas, x, y, size, size, sigilX[kind], abilityY, sigilSize, sigilSize)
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
