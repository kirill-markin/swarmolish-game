import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import { authoredSites, civilianSites } from '../src/content/building-art.ts'
import { buildingDefinitions } from '../src/content/building-definitions.ts'
import { materialRecipes } from '../src/content/materials.ts'
import type { UnitCatalog } from '../src/content/units.ts'
import { portraitSize, figureColumn } from '../src/rendering/portrait-size.ts'
import { paintedProps, propWidth, propHeight } from '../src/rendering/prop-layout.ts'
import { siteFrameWidth, siteHeight } from '../src/rendering/sheet.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { standingArchers } from './unit-atlas.ts'

export async function artwork({ race, order }: UnitCatalog) {
  async function strip(name: string, width: number, height: number) {
    const path = fileURLToPath(new URL(`../art/${name}`, import.meta.url))
    const image = await loadImage(path)
    if (image.width !== width || image.height !== height) throw new RangeError(`Expected ${width}×${height} for ${path}`)
    return image as unknown as CanvasImageSource
  }
  const faces = await strip(race + '-faces.png', portraitSize * order.length, portraitSize)
  const portraits = new OffscreenCanvas(order.length * portraitSize, portraitSize)
  const ctx = portraits.getContext('2d')!
  for (const [i, { art }] of order.entries()) {
    ctx.drawImage(faces, figureColumn[art] * portraitSize, 0, portraitSize, portraitSize,
      i * portraitSize, 0, portraitSize, portraitSize)
  }
  const prefix = 'architecture/' + race + '-'
  const w = siteFrameWidth * closeScale, h = siteHeight * closeScale
  const siteRows = authoredSites.filter(kind => buildingDefinitions[race].some(site => site.art === kind))
  const sites = await strip(prefix + 'sites.png', w * materialRecipes.length, h * (1 + siteRows.length))
  const civilian = await strip(prefix + 'civilian.png', w / 2 * civilianSites.length, h / 2)
  const props = await strip(prefix + 'props.png', propWidth * closeScale * paintedProps.length, propHeight * closeScale)
  const walls = await strip(prefix + 'walls.png', 8 * 256, materialRecipes.length * 4 * 256)
  const ruins = await strip(prefix + 'ruins.png', 2048, 1280)
  const destruction = await strip('destruction.png', 1152, 864)
  return { race, ruins, destruction, portraits, sites, siteRows, civilian, props, walls, guards: await standingArchers(race) }
}
