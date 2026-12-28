import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Canvas } from '@napi-rs/canvas'
import sharp from 'sharp'
import { strongholds } from '../src/content/buildings.ts'
import { materialAt, materialFor } from '../src/content/materials.ts'
import { unitCatalogs, type UnitCatalog } from '../src/content/units.ts'
import { debris, embers } from '../src/rendering/damage.ts'
import { deathFrames } from '../src/rendering/effects.ts'
import { ridgeX, treeTile } from '../src/rendering/landscape.ts'
import { digitSheet } from '../src/rendering/numbers.ts'
import { shade } from '../src/rendering/shadows.ts'
import { atlasWidth, boltTiles, damageY, landscapeY, siteDamageX, siteFrames, smoke } from '../src/rendering/sheet.ts'
import { atlas, impact, towerBar } from '../src/rendering/soldier.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { portraitOffset, portraitSize, starterFrames, unitAtlas, unitPortraits } from '../src/rendering/unit-sheet.ts'
import { vanishFrames, vanishRow } from '../src/rendering/vanish.ts'

type Region = Readonly<{ u: number, v: number, width: number, height: number }>

const strip = (u: number, v: number, size: number, frames: number): Region => ({ u, v, width: size * frames, height: size })

const openingHutRecipe = materialFor(materialAt(strongholds.hut.materialSchedule, 1)).art
const opening: readonly Region[] = [
  strip(boltTiles.u, boltTiles.v, boltTiles.size, directions),
  strip(impact.u, impact.v, impact.size, impact.frames),
  { u: atlasWidth - directions * tile, v: vanishRow(0), width: directions * tile, height: vanishFrames * tile },
  { ...siteFrames('hut', openingHutRecipe), width: siteDamageX + 3 * 144, height: 152 },
  strip(debris.u, damageY, debris.size, debris.frames),
  strip(embers.u, damageY, embers.size, embers.frames),
  { u: smoke.u, v: smoke.v, width: smoke.size * smoke.frames, height: smoke.height },
  { u: towerBar.u, v: towerBar.v, width: towerBar.width + 2 * towerBar.border, height: 2 * (towerBar.height + towerBar.border) },
  digitSheet,
  shade.outpost, shade.troop, ...shade.vanish, ...shade.arrows, ...shade.fallenTroop,
  { u: 0, v: landscapeY, width: ridgeX, height: treeTile.height },
]

function openingScenery(source: OffscreenCanvas): OffscreenCanvas {
  const canvas = new OffscreenCanvas(source.width, source.height)
  const ctx = canvas.getContext('2d')!
  for (const { u, v, width, height } of opening) ctx.drawImage(source, u, v, width, height, u, v, width, height)
  return canvas
}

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
  const { size } = await sharp(data, { raw: { width, height, channels: 4 } })
    .webp({ lossless: true, effort: 6 })
    .toFile(fileURLToPath(new URL(name + '.webp', output)))
  console.log(`${name}.webp ${(size / 1000).toFixed(1)} kB`)
}

Object.assign(globalThis, { OffscreenCanvas: Canvas })
await mkdir(output, { recursive: true })
for (const catalog of Object.values(unitCatalogs)) {
  const { race } = catalog
  const scenery = atlas(race)
  const units = unitAtlas(catalog)
  const portraits = unitPortraits(catalog, units)
  await Promise.all([
    save(race, scenery),
    ...(race === 'humans' ? [save('first', openingScenery(scenery))] : []),
    save(`${race}-start`, openingUnits(catalog, units, portraits)),
    save(`${race}-units`, units),
    save(`${race}-portraits`, portraits),
  ])
}
