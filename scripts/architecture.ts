import type { Race } from '../src/content/races.ts'
import { civilianSites } from '../src/content/building-art.ts'
import { materialRecipes } from '../src/content/materials.ts'
import { paintBombard } from '../src/rendering/bombard.ts'
import { breakTop, crack, paintDamage, paintTowerCollapse, stones, towerFrames } from '../src/rendering/damage.ts'
import { collapse, paintKeep } from '../src/rendering/keep.ts'
import { paintOutpost } from '../src/rendering/outposts.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { propFrame, propHeight, propKinds, propWidth } from '../src/rendering/prop-layout.ts'
import { sailTiles, siteDamageX, siteFrames, siteFrameWidth as w, siteHeight as h } from '../src/rendering/sheet.ts'
import { keepFrames } from '../src/rendering/soldier.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import { paintSails } from '../src/rendering/village.ts'
import { normalizeOutline } from './building-outline.ts'
import { buildingShadow } from './structure-shadows.ts'
import { damageEffects } from './damage-effects.ts'
import { defenseArt } from './defense-art.ts'
import { projectArchitecture } from './site-projection.ts'
import type { artwork } from './art.ts'

type Originals = Awaited<ReturnType<typeof artwork>>
export type ArchitectureFrame = { u: number, v: number, canvas: OffscreenCanvas, translucent?: boolean, profile?: number[] }

function crop(source: CanvasImageSource, left: number, top: number, width: number, height: number) {
  const tile = pixels(width * scale, height * scale)
  tile.ctx.drawImage(source, left * scale, top * scale, tile.canvas.width, tile.canvas.height,
    0, 0, tile.canvas.width, tile.canvas.height)
  return tile.canvas
}

// Reuse the damage geometry in world pixels while keeping the original art at full resolution.
function strip() {
  const brush = pixels((towerFrames + 3) * w * scale, h * scale)
  brush.ctx.scale(scale, scale)
  return brush
}

function cells(source: OffscreenCanvas, frame: ReturnType<typeof siteFrames>) {
  const { u, v, w: width, h: height, top } = frame
  return Array.from({ length: towerFrames + 3 }, (_, i) => ({
    u: u + i * width, v, translucent: i > 0 && i < towerFrames,
    canvas: crop(source, i * w + (w - width) / 2, 115 - top, width, height),
  }))
}

export function* architecture(race: Race, { sites, siteRows, civilian, lodge, props, walls }: Originals) {
  for (const [col, material] of materialRecipes.entries()) {
    const tile = keepFrames(material)
    const source = normalizeOutline(projectArchitecture(crop(sites, col * w, 0, w, h), race, 'keep'))
    const keep = pixels(3 * w * scale, 2 * h * scale)
    keep.ctx.scale(scale, scale)
    const parts = paintKeep(keep.ctx, 0, 0, h, source)
    const frames: ArchitectureFrame[] = [{ u: tile.u, v: tile.v, canvas: source }]
    for (let i = 0; i < 3; i++) {
      frames.push({ u: tile.u + i * w, v: tile.damage, canvas: crop(keep.canvas, i * w, h, w, h) })
    }
    for (const [frame, position] of tile.collapse.entries()) {
      frames.push({ ...position, translucent: true, canvas: collapse(parts, frame, material, race) })
    }
    frames.push(buildingShadow(race, 'keep', material, source, 115))
    yield { name: 'keep-' + material, frames }
    for (const [row, kind] of siteRows.entries()) {
      const intact = normalizeOutline(projectArchitecture(crop(sites, col * w, (row + 1) * h, w, h), race, kind))
      const brush = strip()
      if (kind === 'bombard') paintBombard(brush, 0, 0, siteDamageX, intact, material)
      else paintOutpost(brush, race, kind, material, intact)
      const site = siteFrames(kind, material)
      const frames = cells(brush.canvas, site)
      frames.push(buildingShadow(race, kind, material, intact, site.top))
      yield { name: kind + '-' + material, frames }
    }
  }

  for (const [i, kind] of civilianSites.entries()) {
    const tile = siteFrames(kind, 'wood')
    const source = pixels(w * scale, h * scale)
    const original = kind === 'lodge' && lodge ? crop(lodge, 0, 0, tile.w, tile.h)
      : crop(civilian, i * tile.w, 0, tile.w, tile.h)
    const intact = normalizeOutline(projectArchitecture(original, race, kind))
    source.ctx.drawImage(intact, (w - tile.w) * scale / 2, (115 - tile.top) * scale)
    const brush = strip()
    brush.ctx.drawImage(source.canvas, 0, 0, w, h)
    const damage = paintDamage(brush.ctx, source.canvas, siteDamageX, 0, [
      part => crack(part, 67, 93, -1),
      part => { crack(part, 78, 89, 1); stones(part, 70, 120) },
      part => { breakTop(part, 36, [86, 83, 87, 82, 85, 80, 74, 78]); crack(part, 65, 89, 1) },
    ])
    paintTowerCollapse(brush, damage, 0, ['#ab6a47', '#d99b41', '#643742', '#835368'], .95, kind)
    const frames = cells(brush.canvas, tile)
    frames.push(buildingShadow(race, kind, 'wood', frames[0].canvas, tile.top))
    yield { name: kind, frames }
  }
  for (const [i, kind] of propKinds.entries()) {
    const { u, v } = propFrame({ x: 0, y: 0, kind })
    const canvas = projectArchitecture(crop(props, i * propWidth, 0, propWidth, propHeight), race, kind)
    yield { name: kind, frames: [{ u, v, canvas }] }
  }
  if (race === 'humans') {
    const { size, u, v } = sailTiles
    const frames = Array.from({ length: sailTiles.frames }, (_, i) => {
      const brush = pixels(size * scale, size * scale)
      brush.ctx.translate(size * scale / 2, size * scale / 2)
      paintSails(brush, i)
      return { u: u + i * size, v, canvas: brush.canvas }
    })
    yield { name: 'sails', frames }
  }
  yield { name: 'damage-effects', frames: damageEffects() }
  yield* defenseArt(walls, race)
}
