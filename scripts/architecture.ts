import type { Race } from '../src/content/races.ts'
import { civilianSites, type SiteRecipe } from '../src/content/building-art.ts'
import { materialRecipes, type MaterialRecipe } from '../src/content/materials.ts'
import { paintBombard } from '../src/rendering/bombard.ts'
import { breakTop, crack, paintDamage, scatter, towerFrames } from '../src/rendering/damage.ts'
import { paintKeep } from '../src/rendering/keep.ts'
import { paintOutpost } from '../src/rendering/outposts.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { propFrame, propHeight, propKinds, propWidth } from '../src/rendering/prop-layout.ts'
import { sailTiles, siteDamageX, siteFrames, siteFrameWidth as w, siteHeight as h } from '../src/rendering/sheet.ts'
import { keepFrames } from '../src/rendering/soldier.ts'
import { siteMotion } from '../src/rendering/site-motion.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import { paintSails } from '../src/rendering/village.ts'
import { normalizeOutline } from './building-outline.ts'
import { animateSite } from './site-motion.ts'
import { registerStoneSite } from './architecture-offsets.ts'
import { buildingShadow } from './structure-shadows.ts'
import { collapseKeep, collapseSite } from './ruins.ts'
import { damageEffects } from './damage-effects.ts'
import { defenseArt } from './defense-art.ts'
import { dressProp } from './court-art.ts'
import { projectProp } from './prop-projection.ts'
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

export function* architecture(race: Race, art: Originals) {
  const { sites, siteRows, civilian, props } = art
  const motion: ArchitectureFrame[] = []
  function animate(kind: SiteRecipe | 'keep', material: MaterialRecipe, source: OffscreenCanvas) {
    for (const clip of siteMotion[race][kind] ?? []) {
      if ((clip.material ?? 'wood') === material) motion.push(...animateSite(source, clip))
    }
  }
  for (const [col, material] of materialRecipes.entries()) {
    const tile = keepFrames(material)
    const source = normalizeOutline(crop(sites, col * w, 0, w, h))
    animate('keep', material, source)
    const keep = pixels(3 * w * scale, 2 * h * scale)
    keep.ctx.scale(scale, scale)
    const parts = paintKeep(keep.ctx, 0, 0, h, source, material)
    const frames: ArchitectureFrame[] = [{ u: tile.u, v: tile.v, canvas: source }]
    for (let i = 0; i < 3; i++) {
      frames.push({ u: tile.u + i * w, v: tile.damage, canvas: crop(keep.canvas, i * w, h, w, h) })
    }
    const falling = collapseKeep(art, parts, material)
    for (const [frame, position] of tile.collapse.entries()) {
      frames.push({ ...position, translucent: true, canvas: falling[frame] })
    }
    frames.push(buildingShadow(race, 'keep', material, source, 115))
    yield { name: 'keep-' + material, frames }
    for (const [row, kind] of siteRows.entries()) {
      const intact = normalizeOutline(crop(sites, col * w, (row + 1) * h, w, h))
      if (material === 'stone') registerStoneSite(intact, race, kind)
      animate(kind, material, intact)
      const brush = strip()
      const damaged = kind === 'bombard' ? paintBombard(brush, 0, 0, siteDamageX, intact, material)
        : paintOutpost(brush, race, kind, intact, material)
      collapseSite(brush.ctx, art, kind, material, damaged)
      const site = siteFrames(kind, material)
      const frames = cells(brush.canvas, site)
      frames.push(buildingShadow(race, kind, material, intact, site.top))
      yield { name: kind + '-' + material, frames }
    }
  }

  for (const [i, kind] of civilianSites.entries()) {
    const tile = siteFrames(kind, 'wood')
    const source = pixels(w * scale, h * scale)
    const original = crop(civilian, i * tile.w, 0, tile.w, tile.h)
    const intact = normalizeOutline(original)
    animate(kind, 'wood', intact)
    source.ctx.drawImage(intact, (w - tile.w) * scale / 2, (115 - tile.top) * scale)
    const brush = strip()
    brush.ctx.drawImage(source.canvas, 0, 0, w, h)
    const damage = paintDamage(brush.ctx, source.canvas, siteDamageX, 0, 'wood', [
      part => crack(part, 67, 93, -1),
      part => { crack(part, 78, 89, 1); scatter(part, 70, 120) },
      part => { breakTop(part, 36, [86, 83, 87, 82, 85, 80, 74, 78]); crack(part, 65, 89, 1) },
    ])
    collapseSite(brush.ctx, art, kind, 'wood', damage)
    const frames = cells(brush.canvas, tile)
    frames.push(buildingShadow(race, kind, 'wood', frames[0].canvas, tile.top))
    yield { name: kind, frames }
  }
  yield { name: 'site-motion', frames: motion }
  for (const [i, kind] of propKinds.entries()) {
    const source = projectProp(crop(props, i * propWidth, 0, propWidth, propHeight), race, kind)
    const frames = Array.from({ length: 4 }, (_, variant) => {
      const { u, v } = propFrame({ x: 0, y: 0, kind, variant })
      return { u, v, canvas: dressProp(source, kind, variant) }
    })
    yield { name: kind, frames }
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
  yield { name: 'damage-effects', frames: damageEffects(art.destruction) }
  yield* defenseArt(art)
}
