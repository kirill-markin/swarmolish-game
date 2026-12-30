import { authoredSites, siteRecipes, type SiteRecipe } from '../content/building-art.ts'
import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import { archerY, arrowSize, arrowY } from './archer.ts'
import { deathFrames, guardDeath, infantryDeath } from './effects.ts'
import { pixels } from './pixels.ts'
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
  wall: tile(104, gateY, 50, 20, 19, 6),
  side: tile(154, gateY, 30, 36, 9, 15),
  gate: tile(184, gateY, 74, 22, 32, 6),
  vanish: squash.map((_, i) => tile(104 + i * 20, gateY + 36, 20, 12, 6, 3)),
  arrows: Array.from({ length: directions }, (_, i) => tile((directions + i) * arrowSize, arrowY, arrowSize, arrowSize, 8, 8)),
  fallenGuard: Array.from({ length: deathFrames }, (_, i) => tile(240 + i * 44, castleY + 110, 44, 18, 21, 7)),
  fallenTroop: Array.from({ length: deathFrames }, (_, i) => tile(240 + i * 20, castleY + 128, 20, 10, 10, 3)),
}

// Eight columns between the gate and arrow strips. Civilian art is shared across materials.
export function siteShadow(recipe: SiteRecipe | 'keep', material: MaterialRecipe): Shadow {
  const row = recipe === 'keep' ? 0 : siteRecipes.indexOf(recipe) + 1
  const variants = authoredSites.length + 1
  const i = row < variants ? row * materialRecipes.length + materialRecipes.indexOf(material)
    : variants * materialRecipes.length + row - variants
  return tile(i % 8 * 162, archerY + Math.floor(i / 8) * 54, 162, 54, 60, 17)
}

export function paintShadows({ ctx }: ReturnType<typeof pixels>) {
  // Union opaque shapes before applying opacity so the projected volumes meet without seams.
  const mask = pixels(shade.fallenGuard[0].width, shade.fallenGuard[0].height)
  function stamp(shape: Shadow, opacity: number, paint: (brush: ReturnType<typeof pixels>) => void) {
    mask.ctx.clearRect(0, 0, shape.width, shape.height)
    mask.ctx.save()
    mask.ctx.translate(shape.left, shape.top)
    paint(mask)
    mask.ctx.restore()
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.drawImage(mask.canvas, 0, 0, shape.width, shape.height, shape.u, shape.v, shape.width, shape.height)
    ctx.restore()
  }

  for (const [i, [width, height, lift]] of squash.entries()) {
    stamp(shade.vanish[i], .4 * height / 32, ({ box }) => {
      const r = Math.round(5 * width / 32)
      for (let h = 0; h <= 14 * height / 32; h++) {
        const x = castX(lift + h), y = castY(lift + h)
        box(x - r, y - 1, 2 * r, 2, shadowInk)
        box(x - r / 2, y - 2, r, 4, shadowInk)
      }
    })
  }
  stamp(shade.shell, .32, ({ box }) => {
    box(-6, -1, 12, 3, shadowInk)
    box(-4, -2, 9, 5, shadowInk)
  })
  for (const [i, arrow] of shade.arrows.entries()) {
    const angle = 2 * Math.PI * i / shade.arrows.length
    const x = 5 * Math.cos(angle), y = 5 * Math.sin(angle)
    stamp(arrow, .28, ({ line }) => line(-x, -y, x, y, shadowInk, 2))
  }
  for (let i = 0; i < deathFrames; i++) {
    for (const [body, shape] of [[guardDeath, shade.fallenGuard[i]], [infantryDeath, shade.fallenTroop[i]]] as const) {
      stamp(shape, .4 * Math.min(1, (deathFrames - i) / 3), mask => {
        const { width, height, v, feet } = body
        mask.ctx.transform(.65, 0, -.25, -.125, 0, 0)
        mask.ctx.drawImage(ctx.canvas, i * width, v, width, height, -width / 2, -feet, width, height)
        mask.ctx.resetTransform()
        mask.ctx.globalCompositeOperation = 'source-in'
        mask.box(0, 0, shape.width, shape.height, shadowInk)
      })
    }
  }
}
