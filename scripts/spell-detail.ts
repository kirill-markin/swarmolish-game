import { fileURLToPath } from 'node:url'
import sharp, { type Sharp } from 'sharp'
import { pixels, scaledBrushes } from '../src/rendering/pixels.ts'
import { paintSigil } from '../src/rendering/magic-art.ts'
import { greatSpells, greatSpellScale, magicCells, sigilSize, sigilX, type Sigil } from '../src/rendering/magic-tiles.ts'
import { spellPages } from '../src/rendering/spell-pages.ts'
import { overviewCrop, overviewFields, overviewFieldSize, overviewRings, overviewRingSize } from '../src/rendering/overview-layout.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { abilityY } from '../src/rendering/sheet.ts'
import { cell, projectGreatSpells, projectMagic } from './magic-projection.ts'
import { paintIce } from './ice-art.ts'
import { paintRestoration } from './restoration-art.ts'
import { paintArcaneDetail } from './arcane-detail.ts'
import { paintGreatDetail } from './great-spell-detail.ts'
import { paintKingdomDetail } from './kingdom-detail.ts'
import { paintInfernoDetail } from './inferno-detail.ts'
import { packCells } from './pack-close.ts'

type Kind = typeof spellPages[keyof typeof spellPages]['cells'][number]

export type SpellArt = Map<Sigil, OffscreenCanvas>
async function projected(name: string, width: number, height: number, project: typeof projectMagic) {
  const source = sharp(fileURLToPath(new URL('../art/' + name + '.png', import.meta.url)))
  const meta = await source.metadata()
  if (meta.width !== width || meta.height !== height || !meta.hasAlpha) throw new RangeError('Unexpected spell sheet ' + name)
  const bytes = await source.ensureAlpha().raw().toBuffer()
  return sharp(project(bytes, width), { raw: { width, height, channels: 4 } })
}

// Interpolate the painted masses, then resolve their boundaries and thin highlights
// on the final grid. Each motif has a separate pass for the smallest features.
async function study(source: Sharp, index: number, columns: number, side: number, size: number) {
  const left = index % columns * side, top = Math.floor(index / columns) * side
  const buffer = await source.clone().extract({ left, top, width: side, height: side })
    .resize(size, size, { kernel: 'cubic' }).sharpen({ sigma: size / side * .6, m1: .6, m2: 2 }).raw().toBuffer()
  const page = pixels(size, size)
  const data = page.ctx.createImageData(size, size)
  data.data.set(buffer)
  for (let i = 3; i < data.data.length; i += 4) {
    const a = data.data[i]
    if (a < 8) data.data[i] = 0
    else if (a > 235) data.data[i] = 255
  }
  page.ctx.putImageData(data, 0, 0)
  return page
}

function overviewSheet() {
  const width = Math.max(overviewRingSize * overviewRings.length, overviewFieldSize * overviewFields.length)
  const sheet = pixels(width, overviewRingSize + overviewFieldSize)
  const { ctx } = sheet
  const scale = overviewRingSize / sigilSize
  const brush = { ...sheet, ...scaledBrushes(ctx, scale) }
  for (const [i, kind] of overviewRings.entries()) {
    ctx.save()
    ctx.translate((i + .5) * overviewRingSize, overviewRingSize / 2)
    ctx.scale(scale, scale)
    paintSigil(brush, kind)
    ctx.restore()
  }
  return sheet
}

export async function buildSpellDetails(save: (name: string, canvas: OffscreenCanvas) => Promise<void>) {
  const magic = await projected('magic', 8 * cell, 5 * cell, projectMagic)
  const great = await projected('great-spells', 1254, 1254, projectGreatSpells)
  const layout: Record<string, number[]> = {}
  const base: SpellArt = new Map(), close: SpellArt = new Map()
  const overview = overviewSheet()
  const large = new Set<Sigil>(greatSpells)
  async function draw(kind: Kind, size: number) {
    if (kind === 'star') {
      const { canvas, ctx } = pixels(size, size)
      const scale = size / sigilSize
      ctx.translate(size / 2, size / 2)
      ctx.scale(scale, scale)
      paintSigil({ canvas, ctx, ...scaledBrushes(ctx, scale) }, kind)
      return canvas
    }
    if (kind === 'iceWall' || kind === 'iceCrag' || kind === 'icePeak') {
      const { canvas, ctx } = pixels(size, size)
      paintIce(ctx, kind, size)
      return canvas
    }
    if (kind === 'healing' || kind === 'resurrection') {
      const { canvas, ctx } = pixels(size, size)
      paintRestoration(ctx, kind, size)
      return canvas
    }
    if (kind === 'protectiveDome' || kind === 'shockWave' || kind === 'earthquake' || kind === 'tornado') {
      const { canvas, ctx } = await study(great, greatSpells.indexOf(kind), 2, 627, size)
      paintGreatDetail(ctx, kind, size)
      return canvas
    }
    const { canvas, ctx } = await study(magic, magicCells.indexOf(kind), 8, cell, size)
    if (kind === 'presence' || kind === 'pillar' || kind === 'lava' || kind === 'infernalGate') paintKingdomDetail(ctx, kind, size)
    else if (kind === 'fireball' || kind === 'arrowStorm' || kind === 'giantsFist' || kind === 'portal' || kind === 'timeStop') paintArcaneDetail(ctx, kind, size)
    else paintInfernoDetail(ctx, kind, size)
    return canvas
  }
  for (const [name, { scale, cells }] of Object.entries(spellPages)) {
    const size = sigilSize * scale
    const page = pixels(size * cells.length, size)
    for (const [i, kind] of cells.entries()) {
      const canvas = await draw(kind, size)
      page.ctx.drawImage(canvas, i * size, 0)
      const image = canvas.getContext('2d')!.getImageData(0, 0, size, size)
      const source = sharp(image.data, { raw: { width: size, height: size, channels: 4 } })
      const crop = overviewCrop(sigilX[kind], size)
      if (crop) {
        const tile = overview.ctx.createImageData(crop.size, crop.size)
        tile.data.set(await source.clone().resize(crop.size).raw().toBuffer())
        overview.ctx.putImageData(tile, crop.x, crop.y)
      }
      for (const target of [base, close]) {
        const side = sigilSize * (target === base ? 1 : large.has(kind) ? greatSpellScale : closeScale)
        const small = pixels(side, side)
        const data = small.ctx.createImageData(side, side)
        data.data.set(await source.clone().resize(side).raw().toBuffer())
        small.ctx.putImageData(data, 0, 0)
        target.set(kind, small.canvas)
      }
    }
    const packed = packCells(page.canvas, name, cells.map((_, i) => ({ x: i * size, y: 0, width: size, height: size })))
    layout[name] = cells.flatMap((kind, i) => [sigilX[kind], abilityY, ...packed.layout.slice(i * 6, i * 6 + 6)])
    await save('shared-' + name + '-architecture', packed.canvas)
  }
  await save('overview-spells-detail', overview.canvas)
  return { layout, base, close, magic }
}
