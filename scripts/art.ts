import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import { siteRecipes } from '../src/content/building-art.ts'
import { materialRecipes } from '../src/content/materials.ts'
import type { UnitCatalog } from '../src/content/units.ts'
import { portraitSize, figureColumn } from '../src/rendering/portrait-size.ts'
import type { SitePainter } from '../src/rendering/outposts.ts'

// Read authored strips only in the build. The browser receives the packed atlas.
export async function artwork({ race, order }: UnitCatalog) {
  async function strip(name: string, width: number, height: number) {
    const path = fileURLToPath(new URL(`../art/${race}-${name}.png`, import.meta.url))
    const image = await loadImage(path)
    if (image.width !== width || image.height !== height) throw new RangeError(`Unexpected dimensions for ${path}`)
    return image as unknown as CanvasImageSource
  }
  const rows = ['keep', ...siteRecipes]
  const buildings = await strip('sites', 144 * materialRecipes.length, 152 * rows.length)
  const site: SitePainter = (recipe, material) => {
    const canvas = new OffscreenCanvas(144, 152)
    canvas.getContext('2d')!.drawImage(buildings, -144 * materialRecipes.indexOf(material), -152 * rows.indexOf(recipe))
    return canvas
  }
  const faces = await strip('faces', portraitSize * 15, portraitSize)
  const portraits = new OffscreenCanvas(order.length * portraitSize, portraitSize)
  const ctx = portraits.getContext('2d')!
  for (const [i, { art }] of order.entries()) {
    ctx.drawImage(faces, figureColumn[art] * portraitSize, 0, portraitSize, portraitSize,
      i * portraitSize, 0, portraitSize, portraitSize)
  }
  async function parts(name: string, width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height)
    canvas.getContext('2d')!.drawImage(await strip(name, width, height), 0, 0)
    return canvas
  }
  const walls = await parts('walls', 11 * 64, 3 * 64)
  const foot = await parts('foot', 9 * 48, 6 * 48)
  const specialists = await parts('specialists', 3 * 96, 4 * 96)
  const elites = await parts('elites', 2 * 96, 5 * 96)
  return { site, walls, units: { portraits, foot, specialists, elites } }
}
