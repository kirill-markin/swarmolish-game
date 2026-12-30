import { paintCivilianBuildings } from './civilian-buildings.ts'
import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import { authoredSites } from '../src/content/building-art.ts'
import { materialRecipes } from '../src/content/materials.ts'
import type { UnitCatalog } from '../src/content/units.ts'
import { portraitSize, figureColumn } from '../src/rendering/portrait-size.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { paintCityArt } from '../src/rendering/city-art.ts'
import { fortTile, paintFortArt } from '../src/rendering/fort-art.ts'
import { siteFrameWidth, siteHeight } from '../src/rendering/sheet.ts'
import type { SitePainter } from '../src/rendering/outposts.ts'

// Read authored strips only in the build. The browser receives the packed atlas.
export async function artwork({ race, order }: UnitCatalog) {
  async function strip(name: string, width: number, height: number) {
    const path = fileURLToPath(new URL(`../art/${race}-${name}.png`, import.meta.url))
    const image = await loadImage(path)
    if (image.width !== width || image.height !== height) throw new RangeError(`Unexpected dimensions for ${path}`)
    return image as unknown as CanvasImageSource
  }
  const rows = ['keep', ...authoredSites]
  const buildings = await strip('sites', siteFrameWidth * materialRecipes.length, siteHeight * rows.length)
  const site: SitePainter = (recipe, material) => {
    const canvas = new OffscreenCanvas(siteFrameWidth, siteHeight)
    canvas.getContext('2d')!.drawImage(buildings, -siteFrameWidth * materialRecipes.indexOf(material), -siteHeight * rows.indexOf(recipe))
    return canvas
  }
  const faces = await strip('faces', portraitSize * 15, portraitSize)
  const portraits = new OffscreenCanvas(order.length * portraitSize, portraitSize)
  const ctx = portraits.getContext('2d')!
  for (const [i, { art }] of order.entries()) {
    ctx.drawImage(faces, figureColumn[art] * portraitSize, 0, portraitSize, portraitSize,
      i * portraitSize, 0, portraitSize, portraitSize)
  }
  const source = new OffscreenCanvas(11 * fortTile, materialRecipes.length * fortTile)
  source.getContext('2d')!.drawImage(await strip('walls', source.width, source.height), 0, 0)
  function walls(brush: Brush) {
    paintFortArt(brush, source)
    paintCityArt(brush, race)
    paintCivilianBuildings(brush, race)
  }
  return { site, walls, portraits }
}
