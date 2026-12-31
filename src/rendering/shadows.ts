import { projection } from '../world-core.ts'
import { authoredSites, siteRecipes, type SiteRecipe } from '../content/building-art.ts'
import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { archerY, arrowSize, arrowY, shotAngle } from './archer.ts'
import { pixels, scaledBrushes } from './pixels.ts'
import { gateY } from './rampart.ts'
import { castleY, directions } from './troop.ts'
import { squash } from './vanish.ts'
import { castX, castY, shadowInk } from './lighting.ts'

function tile(u: number, v: number, width: number, height: number, left: number, top: number) {
  return { u, v, width, height, left, top }
}

export type Shadow = ReturnType<typeof tile>
const row = castleY + 30
export const shade = {
  shell: tile(464, row, 14, 8, 7, 4),
  vanish: squash.map((_, i) => tile(104 + i * 20, gateY + 36, 20, 12, 6, 3)),
  arrows: Array.from({ length: directions }, (_, i) => tile((directions + i) * arrowSize, arrowY, arrowSize, arrowSize, 8, 8)),
}

// The strip beside the bombard range holds one shadow per intact defense drawing.
// Damage preserves the same footing. Slots follow the wall sheet through the straight gate.
export const defenseShadows = Object.fromEntries(materialRecipes.map((material, tier) => {
  const tiles = Array.from({ length: 31 }, (_, slot) => {
    const i = tier * 31 + slot
    return tile(i % 11 * 78, arrowY + arrowSize + Math.floor(i / 11) * 44, 78, 44, 32, 18)
  })
  return [material, {
    fort: tiles.slice(0, 11), city: tiles.slice(11, 23), straight: tiles.slice(23, 25),
    gate: tiles[25], reverse: tiles.slice(26, 28), doors: tiles.slice(28, 31),
  }]
}))

// Eight columns between the gate and arrow strips. Civilian art is shared across materials.
export function siteShadow(recipe: SiteRecipe | 'keep', material: MaterialRecipe): Shadow {
  const row = recipe === 'keep' ? 0 : siteRecipes.indexOf(recipe) + 1
  const variants = authoredSites.length + 1
  const i = row < variants ? row * materialRecipes.length + materialRecipes.indexOf(material)
    : variants * materialRecipes.length + row - variants
  return tile(i % 8 * 162, archerY + Math.floor(i / 8) * 54, 162, 54, 62, 17)
}

export function paintShadows({ ctx, scale }: ReturnType<typeof pixels>) {
  // Union opaque shapes before applying opacity so the projected volumes meet without seams.
  const mask = pixels(shade.vanish[0].width * scale, arrowSize * scale)
  mask.ctx.scale(scale, scale)
  const brush = { ...mask, ...scaledBrushes(mask.ctx, scale) }
  function stamp(shape: Shadow, opacity: number, paint: (brush: ReturnType<typeof pixels>) => void) {
    mask.ctx.clearRect(0, 0, shape.width, shape.height)
    mask.ctx.save()
    mask.ctx.translate(shape.left, shape.top)
    paint(brush)
    mask.ctx.restore()
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.drawImage(mask.canvas, 0, 0, shape.width * scale, shape.height * scale, shape.u, shape.v, shape.width, shape.height)
    ctx.restore()
  }

  for (const [i, [width, height, lift]] of squash.entries()) {
    stamp(shade.vanish[i], .4 * height / 32, ({ box }) => {
      const r = Math.round(5 * width / 32)
      for (let h = 0; h <= 14 * height / 32; h += 1 / scale) {
        const x = castX((lift + h) * scale) / scale, y = castY((lift + h) * scale) / scale
        box(x - r, y - 1, 2 * r, 2, shadowInk)
        box(x - r / 2, y - 2, r, 4, shadowInk)
      }
    })
  }
  stamp(shade.shell, .32, ({ oval }) => oval(0, 0, 6, 6 * projection, shadowInk))
  for (const [i, arrow] of shade.arrows.entries()) {
    const angle = shotAngle(i)
    const dx = Math.cos(angle), dy = Math.sin(angle)
    // An arrow's shadow spans the same ground distance at every bearing.
    const half = 5 / Math.hypot(dx, dy / projection)
    const x = half * dx, y = half * dy
    stamp(arrow, .28, ({ line }) => line(-x, -y, x, y, shadowInk, 2))
  }
}
