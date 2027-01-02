import { loadImage } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
import { authoredSites, civilianSites } from '../src/content/building-art.ts'
import { buildingDefinitions } from '../src/content/building-definitions.ts'
import { materialRecipes } from '../src/content/materials.ts'
import type { UnitCatalog } from '../src/content/units.ts'
import { portraitAtlas } from './portrait-atlas.ts'
import { propKinds, propWidth, propHeight } from '../src/rendering/prop-layout.ts'
import { siteFrameWidth, siteHeight } from '../src/rendering/sheet.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { standingArchers } from './unit-atlas.ts'

export async function artwork({ race }: UnitCatalog) {
  async function strip(name: string, width: number, height: number) {
    const path = fileURLToPath(new URL(`../art/${name}`, import.meta.url))
    const image = await loadImage(path)
    if (image.width !== width || image.height !== height) throw new RangeError(`Expected ${width}×${height} for ${path}`)
    return image as unknown as CanvasImageSource
  }
  const portraits = await portraitAtlas(race, 'faces')
  const prefix = 'architecture/' + race + '-'
  const w = siteFrameWidth * closeScale, h = siteHeight * closeScale
  const siteRows = authoredSites.filter(kind => buildingDefinitions[race].some(site => site.art === kind))
  const sites = await strip(prefix + 'sites.png', w * materialRecipes.length, h * (1 + siteRows.length))
  const civilian = await strip(prefix + 'civilian.png', w / 2 * civilianSites.length, h / 2)
  const props = await strip(prefix + 'props.png', propWidth * closeScale * propKinds.length, propHeight * closeScale)
  const gateposts = await strip('architecture/gateposts.png', 4 * 72, 2 * 176)
  const walls = await strip(prefix + 'walls.png', 8 * 256, materialRecipes.length * 4 * 256)
  const ruins = await strip(prefix + 'ruins.png', 2048, 2304)
  const destruction = await strip('destruction.png', 1152, 1440)
  return { race, ruins, destruction, portraits, sites, siteRows, civilian, props, walls, gateposts, guards: await standingArchers(race) }
}
