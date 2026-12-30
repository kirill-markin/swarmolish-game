import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Canvas } from '@napi-rs/canvas'
import sharp from 'sharp'
import '../src/campaign-codec.ts'
import { unitCatalogs, type UnitCatalog } from '../src/content/units.ts'
import { capitalSite } from '../src/generation/campaign-base.ts'
import { validateOpening } from '../src/generation/opening-level.ts'
import { bakeGroveShadows } from './grove-shadows.ts'
import { unitAtlas } from './unit-atlas.ts'
import { buildArchitecture } from './architecture-atlas.ts'
import { battleArt } from './battle-art.ts'
import { brushes } from '../src/rendering/pixels.ts'
import { buildEffects } from './effect-atlas.ts'
import { artwork } from './art.ts'
import { openingScenery } from './opening-scenery.ts'
import { canopyWidth, landscapeHeight } from '../src/rendering/landscape.ts'
import { landscapeY } from '../src/rendering/sheet.ts'
import { unitBar } from '../src/rendering/numbers.ts'
import { atlas } from '../src/rendering/soldier.ts'
import { portraitOffset, starterFrames, unitViews } from '../src/rendering/unit-sheet.ts'
import { portraitSize } from '../src/rendering/portrait-size.ts'

function openingUnits(catalog: UnitCatalog, source: OffscreenCanvas, portraits: OffscreenCanvas): OffscreenCanvas {
  const { body, height } = starterFrames(catalog)
  const width = unitViews * body.width
  const canvas = new OffscreenCanvas(width, height + portraitSize)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, body.u, body.v, width, height, 0, 0, width, height)
  ctx.drawImage(portraits, portraitOffset(catalog, catalog.opening.starter), 0, portraitSize, portraitSize, 0, height, portraitSize, portraitSize)
  return canvas
}

const output = new URL('../src/generated/', import.meta.url)

async function save(name: string, canvas: OffscreenCanvas, palette?: OffscreenCanvas): Promise<void> {
  const { width, height } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  const source = sharp(data, { raw: { width, height, channels: 4 } })
  // A shared palette keeps rotated projectiles compact without dithering.
  const opening = name === 'first' || name.endsWith('-start')
  const quantize = opening || name === 'shared-combat-architecture'
  const sheet = quantize ? sharp(await source.png({ palette: true, quality: 78, dither: 0 }).toBuffer()) : source
  if (palette) {
    // The opening quantizer merges the tiny HP swatches with terrain and digit colors.
    const { u, v, width, height } = unitBar
    const { data } = palette.getContext('2d')!.getImageData(u, v, width, height)
    sheet.composite([{ input: Buffer.from(data), raw: { width, height, channels: 4 }, left: u, top: v }])
  }
  // In lossless mode quality controls compression time. Search harder on
  // the startup path and on large sheets with many character palettes.
  const { size } = await sheet
    .webp({ lossless: true, effort: name.endsWith('-close') || name.endsWith('-architecture') ? 1 : 6, quality: opening || name.endsWith('-units') ? 100 : 80 })
    .toFile(fileURLToPath(new URL(name + '.webp', output)))
  console.log(`${name}.webp ${(size / 1000).toFixed(1)} kB`)
}

const capital = capitalSite(0)
for (const { race } of Object.values(unitCatalogs)) validateOpening(race)

Object.assign(globalThis, { OffscreenCanvas: Canvas })
await mkdir(output, { recursive: true })
await buildEffects(output, save)
const battle = await battleArt(1)
for (const catalog of Object.values(unitCatalogs)) {
  const { race } = catalog
  const art = await artwork(catalog)
  const scenery = atlas(race)
  const ctx = scenery.getContext('2d')!
  const brush = { ctx, canvas: scenery, ...brushes(ctx) }
  for (const strip of battle) strip.paint(brush)
  await buildArchitecture(race, art, scenery, output, save)
  if (race === capital.race) {
    const groves = new OffscreenCanvas(canopyWidth, landscapeHeight)
    groves.getContext('2d')!.drawImage(scenery, 0, -landscapeY)
    await save('groves', groves)
    await bakeGroveShadows(groves, output)
  }
  const units = await unitAtlas(catalog, save)
  await Promise.all([
    save(race, scenery),
    ...(race === capital.race ? [save('first', openingScenery(scenery, capital.biome), scenery)] : []),
    save(`${race}-start`, openingUnits(catalog, units, art.portraits)),
    save(`${race}-units`, units),
    save(`${race}-portraits`, art.portraits),
  ])
}
