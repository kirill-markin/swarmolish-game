import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Canvas } from '@napi-rs/canvas'
import sharp from 'sharp'
import '../src/campaign-codec.ts'
import { buildingCatalogs } from '../src/content/buildings.ts'
import { unitCatalogs, type UnitCatalog } from '../src/content/units.ts'
import { capitalSite } from '../src/generation/campaign-base.ts'
import { validateOpening } from '../src/generation/opening-level.ts'
import { deathFrames } from '../src/rendering/effects.ts'
import { artwork } from './art.ts'
import { openingScenery } from './opening-scenery.ts'
import { canopyWidth, landscapeHeight } from '../src/rendering/landscape.ts'
import { landscapeY } from '../src/rendering/sheet.ts'
import { atlas } from '../src/rendering/soldier.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { portraitOffset, starterFrames, unitAtlas } from '../src/rendering/unit-sheet.ts'
import { portraitSize } from '../src/rendering/portrait-size.ts'

function openingUnits(catalog: UnitCatalog, source: OffscreenCanvas, portraits: OffscreenCanvas): OffscreenCanvas {
  const { body, fall, height, portraitX } = starterFrames(catalog)
  const width = directions * body.width
  const canvas = new OffscreenCanvas(width, height + fall.height)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, body.u, body.v, width, height, 0, 0, width, height)
  ctx.drawImage(source, fall.u, fall.v, deathFrames * fall.width, fall.height, 0, height, deathFrames * fall.width, fall.height)
  ctx.drawImage(portraits, portraitOffset(catalog, catalog.opening.starter), 0, portraitSize, portraitSize, portraitX, height, portraitSize, portraitSize)
  return canvas
}

const output = new URL('../src/generated/', import.meta.url)

async function save(name: string, canvas: OffscreenCanvas): Promise<void> {
  const { width, height } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  const source = sharp(data, { raw: { width, height, channels: 4 } })
  // Share one palette across the opening scenery, preserving hard edges and transparency.
  const sheet = name === 'first' ? sharp(await source.png({ palette: true, quality: 78, dither: 0 }).toBuffer()) : source
  const { size } = await sheet
    .webp({ lossless: true, effort: 6 })
    .toFile(fileURLToPath(new URL(name + '.webp', output)))
  console.log(`${name}.webp ${(size / 1000).toFixed(1)} kB`)
}

const capital = capitalSite(0)
for (const { race } of Object.values(unitCatalogs)) validateOpening(race)

Object.assign(globalThis, { OffscreenCanvas: Canvas })
await mkdir(output, { recursive: true })
for (const catalog of Object.values(unitCatalogs)) {
  const { race } = catalog
  const { site, walls, units: sources } = await artwork(catalog)
  const { portraits } = sources
  const scenery = atlas(race, site, walls)
  if (race === capital.race) {
    const groves = new OffscreenCanvas(canopyWidth, landscapeHeight)
    groves.getContext('2d')!.drawImage(scenery, 0, -landscapeY)
    await save('groves', groves)
  }
  const units = unitAtlas(catalog, sources)
  await Promise.all([
    save(race, scenery),
    ...(race === capital.race ? [save('first', openingScenery(scenery, buildingCatalogs[race].strongholds.hut, race, capital.biome))] : []),
    save(`${race}-start`, openingUnits(catalog, units, portraits)),
    save(`${race}-units`, units),
    save(`${race}-portraits`, portraits),
  ])
}
