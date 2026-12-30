import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import { authoredSites, civilianSites } from '../src/content/building-art.ts'
import { materialRecipes } from '../src/content/materials.ts'
import type { UnitCatalog } from '../src/content/units.ts'
import { portraitSize, figureColumn } from '../src/rendering/portrait-size.ts'
import { propKinds, propWidth, propHeight } from '../src/rendering/prop-layout.ts'
import { siteFrameWidth, siteHeight } from '../src/rendering/sheet.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'

export async function artwork({ race, order }: UnitCatalog) {
  async function strip(name: string, width: number, height: number) {
    const path = fileURLToPath(new URL(`../art/${name}.png`, import.meta.url))
    const image = await loadImage(path)
    if (image.width !== width || image.height !== height) throw new RangeError(`Expected ${width}×${height} for ${path}`)
    return image as unknown as CanvasImageSource
  }
  const faces = await strip(race + '-faces', portraitSize * 15, portraitSize)
  const portraits = new OffscreenCanvas(order.length * portraitSize, portraitSize)
  const ctx = portraits.getContext('2d')!
  for (const [i, { art }] of order.entries()) {
    ctx.drawImage(faces, figureColumn[art] * portraitSize, 0, portraitSize, portraitSize,
      i * portraitSize, 0, portraitSize, portraitSize)
  }
  const prefix = 'architecture/' + race + '-'
  const w = siteFrameWidth * closeScale, h = siteHeight * closeScale
  const sites = await strip(prefix + 'sites', w * materialRecipes.length, h * (1 + authoredSites.length))
  const civilian = await strip(prefix + 'civilian', w / 2 * civilianSites.length, h / 2)
  const props = await strip(prefix + 'props', propWidth * closeScale * propKinds.length, propHeight * closeScale)
  const walls = await strip(prefix + 'walls', 8 * 256, 12 * 256)
  return { portraits, sites, civilian, props, walls }
}
