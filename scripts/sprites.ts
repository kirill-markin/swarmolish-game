import { emblemAtlas, kingdomAtlas, recallAtlas } from './emblem-atlas.ts'
import { settlementAtlas } from './settlement-atlas.ts'
import { groveBounds } from './handbook-groves.ts'
import { handbookTerrain } from './handbook-terrain.ts'
import { portraitAtlas } from './portrait-atlas.ts'
import { disasterDetail } from './disaster-detail.ts'
import { disasterAtlas } from './disaster-atlas.ts'
import { writeFile } from 'node:fs/promises'
import { Canvas } from '@napi-rs/canvas'
import sharp from 'sharp'
import '../src/campaign-codec.ts'
import { unitCatalogs, type UnitCatalog } from '../src/content/units.ts'
import { capitalSite } from '../src/generation/campaign-base.ts'
import { validateOpening } from '../src/generation/opening-level.ts'
import { bakeGroveShadows } from './grove-shadows.ts'
import { unitAtlas } from './unit-atlas.ts'
import { wizardFrame } from '../src/rendering/wizard-frame.ts'
import { wizardAtlas, wizardFallAtlas } from './wizard-atlas.ts'
import { packClose } from './pack-close.ts'
import { buildArchitecture } from './architecture-atlas.ts'
import { battleArt } from './battle-art.ts'
import { brushes, pixels } from '../src/rendering/pixels.ts'
import { buildEffects } from './effect-atlas.ts'
import { artwork } from './art.ts'
import { openingBark, openingScenery, packOpening } from './opening-scenery.ts'
import { sculptureSheets } from './sculptures.ts'
import { treeWidth } from '../src/rendering/landscape-layout.ts'
import { basaltRow, canopyWidth, landscapeHeight } from '../src/rendering/landscape.ts'
import { sigils, sigilSize, sigilX } from '../src/rendering/magic-tiles.ts'
import { abilityY, landscapeY } from '../src/rendering/sheet.ts'
import { unitBar } from '../src/rendering/numbers.ts'
import { atlas } from '../src/rendering/soldier.ts'
import { closeScale, portraitOffset, starterFrames, unitViews } from '../src/rendering/unit-sheet.ts'
import { portraitSize } from '../src/rendering/portrait-size.ts'

function openingUnits(catalog: UnitCatalog, source: OffscreenCanvas, portraits: OffscreenCanvas, wizard: OffscreenCanvas): OffscreenCanvas {
  const { body, height, wizardU, shadowU } = starterFrames(catalog)
  const width = unitViews * body.width
  const { initialFacing, width: w, height: h, rows, shadowRows } = wizardFrame
  const canvas = new OffscreenCanvas(width, height + h)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, body.u, body.v, width, height, 0, 0, width, height)
  ctx.drawImage(wizard, initialFacing * w, 0, w, h, wizardU, height, w, h)
  ctx.drawImage(wizard, initialFacing * w, rows * h, w, shadowRows, shadowU, height, w, shadowRows)
  ctx.drawImage(portraits, portraitOffset(catalog, catalog.opening.starter), 0, portraitSize, portraitSize, 0, height, portraitSize, portraitSize)
  return canvas
}

async function writeSheet(output: URL, name: string, canvas: OffscreenCanvas,
  { palette, shadow }: { palette?: OffscreenCanvas, shadow?: number[] } = {}): Promise<void> {
  const { width, height } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  const raw = { width, height, channels: 4 as const }
  let sheet = sharp(data, { raw })
  const opening = name === 'first' || name.endsWith('-start')
  const destruction = shadow || name.endsWith('-damage-effects-architecture')
  const combat = name.startsWith('shared-spell-') || name === 'shared-combat-architecture' || name === 'shared-magic-architecture' || name === 'shared-great-spells-architecture'
  if (opening || destruction || combat || name.endsWith('-site-motion-architecture')) {
    // Leave room in the 256-color WebP palette for exact shadows and edge alpha.
    const timber = shadow && name.endsWith('-wood-architecture')
    const quality = timber ? 40 : name.includes('-keep-') ? 53 : destruction ? 56 : 78
    sheet = sharp(await sheet.png({ palette: true, quality, dither: 0 }).toBuffer())
    if (shadow) {
      // Keep opaque silhouettes and the separate contact shadow exact. Dust shares the building palette.
      const colors = await sheet.ensureAlpha().raw().toBuffer()
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] === 255 || !data[i]) colors[i] = data[i]
      }
      const [x, y, left, top, right, bottom] = shadow
      for (let row = y; row < y + bottom - top; row++) {
        const offset = (row * width + x) * 4
        colors.set(data.subarray(offset, offset + (right - left) * 4), offset)
      }
      sheet = sharp(colors, { raw })
    }
  }
  if (palette) {
    // The opening quantizer merges the tiny HP swatches with terrain and digit colors.
    const { u, v, width, height } = unitBar
    const { data } = palette.getContext('2d')!.getImageData(u, v, width, height)
    sheet.composite([
      { input: Buffer.from(data), raw: { width, height, channels: 4 }, left: u, top: v },
      openingBark(canvas, capital.biome),
    ])
    const packed = packOpening(await sheet.ensureAlpha().raw().toBuffer(), capital.biome)
    sheet = sharp(packed.pixels, { raw: packed.raw })
  }
  // In lossless mode quality controls compression time. Search harder on
  // the startup path and on large sheets with many character palettes.
  const architecture = name.endsWith('-architecture')
  const effort = name.endsWith('-close') || architecture ? 1 : 6
  const quality = opening || name.endsWith('-units') ? 100 : 80
  let bytes = await sheet.webp({ lossless: true, effort, quality }).toBuffer()
  // Minor changes in shadow colors can push a packed sheet into a much larger encoding.
  if (architecture && bytes.length > 200_000) {
    const compact = await sheet.webp({ lossless: true, effort: 2, quality }).toBuffer()
    if (compact.length < bytes.length) bytes = compact
  }
  await writeFile(new URL(name + '.webp', output), bytes)
  console.log(`${name}.webp ${(bytes.length / 1000).toFixed(1)} kB`)
}

const capital = capitalSite(0)
for (const { race } of Object.values(unitCatalogs)) validateOpening(race)

export async function renderSprites(output: URL) {
  Object.assign(globalThis, { OffscreenCanvas: Canvas })
  const save = writeSheet.bind(null, output)
  const sculptures = await sculptureSheets()
  await save('terrain-sculpture-0-2', sculptures.medium)
  await save('terrain-sculpture-0-' + closeScale, sculptures.close)
  await writeFile(new URL('handbook-groves.json', output), JSON.stringify(await groveBounds(sculptures.close)))
  await save('handbook-terrain', await handbookTerrain())
  await save('emblems', await emblemAtlas())
  await save('kingdom-emblems', await kingdomAtlas())
  await save('recall', await recallAtlas())
  await save('settlements', await settlementAtlas())
  const disasters = await disasterAtlas()
  await save('disasters', disasters)
  await save('disaster-detail', await disasterDetail(disasters))
  await save('wizard-fall', await wizardFallAtlas())
  const poses = await wizardAtlas(1)
  await save('wizard', poses)
  const wizard = packClose(await wizardAtlas(closeScale), 'wizard', closeScale)
  await save('wizard-close', wizard.canvas)
  await writeFile(new URL('wizard-close.json', output), JSON.stringify(wizard.layout))
  const battle = [await buildEffects(output, save), ...await battleArt(1)]
  for (const catalog of Object.values(unitCatalogs)) {
    const { race } = catalog
    const art = await artwork(catalog)
    const scenery = atlas()
    const ctx = scenery.getContext('2d')!
    ctx.drawImage(sculptures.base, treeWidth, landscapeY + basaltRow)
    const brush = { ctx, canvas: scenery, ...brushes(ctx) }
    for (const strip of battle) strip.paint(brush)
    await buildArchitecture(race, art, scenery, output, save)
    if (race === capital.race) {
      const spells = pixels(sigils.length * sigilSize, sigilSize)
      spells.ctx.drawImage(scenery, -sigilX.fire, -abilityY)
      await save('overview-spells', spells.canvas)
      const groves = new OffscreenCanvas(canopyWidth, landscapeHeight)
      groves.getContext('2d')!.drawImage(scenery, 0, -landscapeY)
      await save('groves', groves)
      await bakeGroveShadows(groves, output)
    }
    const units = await unitAtlas(catalog, output, save)
    await Promise.all([
      save(race, scenery),
      ...(race === capital.race ? [save('first', openingScenery(scenery, capital.biome), { palette: scenery })] : []),
      save(`${race}-start`, openingUnits(catalog, units, art.portraits, poses)),
      save(`${race}-units`, units),
      save(`${race}-portraits`, art.portraits),
      save(`${race}-portraits-detail`, await portraitAtlas(race)),
    ])
  }
}
