import { closeScale } from './unit-sheet.ts'
import { pixels } from './pixels.ts'
import { breakTop, crack, paintDamage, stones } from './damage.ts'

export function paintKeep(ctx: OffscreenCanvasRenderingContext2D, u: number, v: number, damageY: number, keep: OffscreenCanvas) {
  ctx.drawImage(keep, u, v, 144, 152)
  const ruined = paintDamage(ctx, keep, u, damageY, [
    tile => {
      crack(tile, 74, 80, 1)
      stones(tile, 62, 131)
    },
    tile => {
      breakTop(tile, 4, [64, 69, 72, 75, 63, 67, 55, 51])
      crack(tile, 36, 87, -1)
      stones(tile, 114, 125)
    },
    tile => {
      breakTop(tile, 44, [53, 51, 60, 53, 65, 57, 55, 62, 48, 47, 54, 59, 65])
      breakTop(tile, 104, [72, 81, 76, 80, 71, 68, 72, 74])
      crack(tile, 85, 100, -1)
    },
  ])
  // Split through the two tower seams so the wings fall independently.
  return [0, 47, 98].map((x, i) => {
    const { canvas, ctx } = pixels(keep.width, keep.height)
    const w = [47, 51, 46][i]
    ctx.drawImage(ruined, x * closeScale, 0, w * closeScale, keep.height, x * closeScale, 0, w * closeScale, keep.height)
    return { image: canvas, delay: [0, 1.5, .5][i], drift: i - 1 }
  })
}

export const collapseFrames = 9
